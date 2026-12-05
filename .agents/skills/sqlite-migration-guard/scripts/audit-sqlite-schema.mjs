import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

function toPosix(root, targetPath) {
  return path.relative(root, targetPath).split(path.sep).join("/");
}

function stripSqlComments(sql) {
  return sql.replace(/\/\*[\s\S]*?\*\//gu, " ").replace(/--[^\n]*/gu, " ");
}

function normalizeIdent(raw) {
  return raw.replace(/["`[\]]/gu, "").toLowerCase();
}

function extractTriggerBody(sql, beginEndIdx) {
  const tokenRx = /\b(BEGIN|CASE|END)\b|'(?:''|[^'])*'/giu;
  tokenRx.lastIndex = beginEndIdx;
  let depth = 1;
  let match;
  while ((match = tokenRx.exec(sql)) !== null) {
    const word = match[1]?.toUpperCase();
    if (!word) continue;
    if (word === "BEGIN" || word === "CASE") depth += 1;
    else if (word === "END") {
      depth -= 1;
      if (depth === 0) return { endIdx: tokenRx.lastIndex, body: sql.slice(beginEndIdx, match.index) };
    }
  }
  return { endIdx: sql.length, body: sql.slice(beginEndIdx) };
}

function parseTriggersFromSql(cleaned, rel, version, activeTriggers) {
  const stmtRx = /\b(?:DROP\s+TRIGGER\s+(?:IF\s+EXISTS\s+)?([A-Za-z0-9_"`[\]]+)|CREATE\s+(?:TEMP\s+|TEMPORARY\s+)?TRIGGER\s+(?:IF\s+NOT\s+EXISTS\s+)?([A-Za-z0-9_"`[\]]+)([\s\S]*?)\bBEGIN\b)/giu;
  let match;
  while ((match = stmtRx.exec(cleaned)) !== null) {
    if (match[1]) {
      activeTriggers.delete(normalizeIdent(match[1]));
      continue;
    }
    const rawName = match[2].replace(/["`[\]]/gu, "");
    const header = match[3];
    const { endIdx, body } = extractTriggerBody(cleaned, stmtRx.lastIndex);
    stmtRx.lastIndex = endIdx;
    activeTriggers.set(normalizeIdent(rawName), { name: rawName, header, body, file: rel, version });
  }
}

function discoverMigrationFiles(dir, migrationsDirRel) {
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  const files = [];
  for (const entry of entries) {
    if (entry.isFile() && entry.name.endsWith(".sql")) {
      files.push({
        name: entry.name,
        versionSource: entry.name,
        rel: `${migrationsDirRel}/${entry.name}`,
        full: path.join(dir, entry.name),
      });
    } else if (entry.isDirectory() && !entry.name.startsWith(".")) {
      const upSql = path.join(dir, entry.name, "up.sql");
      if (fs.existsSync(upSql)) {
        files.push({
          name: `${entry.name}/up.sql`,
          versionSource: entry.name,
          rel: `${migrationsDirRel}/${entry.name}/up.sql`,
          full: upSql,
        });
      }
    }
  }
  return files;
}

function auditMigrations(root, migrationsDirRel, options, findings, warnings) {
  const dir = path.resolve(root, migrationsDirRel);
  if (!fs.existsSync(dir)) {
    findings.push({ file: migrationsDirRel, rule: "missing-migrations-dir", message: `not found: ${migrationsDirRel}` });
    return 0;
  }

  const sqlFiles = discoverMigrationFiles(dir, migrationsDirRel);
  if (sqlFiles.length === 0) {
    warnings.push(`No .sql migrations discovered under ${migrationsDirRel}`);
    return 0;
  }

  const seenVersions = new Map();
  const virtualTables = new Set();
  const activeTriggers = new Map();
  const parsedFiles = [];

  for (const { name, versionSource, rel, full } of sqlFiles) {
    const versionMatch = versionSource.match(/^(\d+)[_-]/u);
    const version = versionMatch ? Number(versionMatch[1]) : null;
    if (!versionMatch) {
      findings.push({ file: rel, rule: "migration-numeric-prefix", message: "migration name must start with `<digits>_` or `<digits>-`" });
    } else if (seenVersions.has(version)) {
      findings.push({
        file: rel,
        rule: "duplicate-migration-version",
        message: `duplicate migration version ${version} (also used by ${seenVersions.get(version)})`,
      });
    } else {
      seenVersions.set(version, name);
    }

    const cleaned = stripSqlComments(fs.readFileSync(full, "utf8"));
    for (const m of cleaned.matchAll(/CREATE\s+VIRTUAL\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([A-Za-z0-9_"`[\]]+)/giu)) {
      virtualTables.add(normalizeIdent(m[1]));
    }
    parsedFiles.push({ name, rel, version, cleaned });
  }

  parsedFiles.sort((a, b) => (a.version ?? 0) - (b.version ?? 0));
  for (const item of parsedFiles) {
    parseTriggersFromSql(item.cleaned, item.rel, item.version, activeTriggers);
  }

  const sinceVersion = options.sinceVersion ?? 0;
  for (const trigger of activeTriggers.values()) {
    if (sinceVersion > 0 && (trigger.version ?? 0) < sinceVersion) continue;
    const headerUpper = trigger.header.replace(/\s+/gu, " ").toUpperCase();
    if (!headerUpper.includes("AFTER UPDATE")) continue;
    const bodyLower = trigger.body.toLowerCase();
    const touchesVirtual = [...virtualTables].some((vt) => new RegExp(`\\b${vt}\\b`, "u").test(bodyLower));
    if (!touchesVirtual) continue;
    if (!headerUpper.includes("UPDATE OF ") && !headerUpper.includes(" WHEN ")) {
      findings.push({
        file: trigger.file,
        rule: "unguarded-fts-update-trigger",
        message: `surviving trigger "${trigger.name}" updates a virtual table on AFTER UPDATE without UPDATE OF or WHEN guard`,
      });
    }
  }

  if (options.upgradesTest && options.upgradePattern) {
    const testPath = path.resolve(root, options.upgradesTest);
    if (!fs.existsSync(testPath)) {
      findings.push({ file: options.upgradesTest, rule: "missing-upgrades-test", message: "upgrades test file not found" });
    } else {
      const testSrc = fs.readFileSync(testPath, "utf8");
      const exempt = new Set(options.exemptVersions ?? []);
      for (const { name, rel, version } of parsedFiles) {
        if (!version || version <= 1 || exempt.has(version)) continue;
        const marker = options.upgradePattern.replace("{prev}", String(version - 1));
        if (!testSrc.includes(marker)) {
          findings.push({
            file: rel,
            rule: "missing-upgrade-coverage",
            message: `migration ${name} is missing upgrade test marker "${marker}" in ${options.upgradesTest}`,
          });
        }
      }
    }
  }

  return sqlFiles.length;
}

function auditRustRawSql(root, srcDirRel, findings) {
  const dir = path.resolve(root, srcDirRel);
  if (!fs.existsSync(dir)) return;

  function walk(current) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (entry.name.startsWith(".") || entry.name === "tests" || entry.name === "migrations" || entry.name === "target") continue;
        walk(full);
      } else if (entry.name.endsWith(".rs") && !entry.name.endsWith("tests.rs") && !entry.name.endsWith("_tests.rs")) {
        const cleaned = fs
          .readFileSync(full, "utf8")
          .replace(/\/\*[\s\S]*?\*\//gu, " ")
          .replace(/\/\/[^\n]*/gu, " ");
        if (cleaned.includes("sqlx::raw_sql")) {
          findings.push({
            file: toPosix(root, full),
            rule: "no-raw-sql",
            message: "non-test sqlx::raw_sql is forbidden; use parameterized sqlx::query",
          });
        }
      }
    }
  }

  walk(dir);
}

export function runSqliteSchemaAudit(options) {
  const root = path.resolve(options.root ?? ".");
  const findings = [];
  const warnings = [];
  const checkedMigrations = options.migrationsDir
    ? auditMigrations(root, options.migrationsDir, options, findings, warnings)
    : 0;
  const rustSrc = options.rustSrcDir ?? options.srcDir;
  if (rustSrc) auditRustRawSql(root, rustSrc, findings);
  return { checkedMigrations, findings, warnings };
}

function main() {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        root: { type: "string", default: "." },
        "migrations-dir": { type: "string" },
        "rust-src-dir": { type: "string" },
        "since-version": { type: "string" },
        "upgrades-test": { type: "string" },
        "upgrade-pattern": { type: "string" },
        format: { type: "string", default: "text" },
        help: { type: "boolean", default: false },
      },
      strict: true,
    }));
  } catch (error) {
    console.error(`Argument error: ${error.message}`);
    process.exit(2);
  }
  if (values.help || (!values["migrations-dir"] && !values["rust-src-dir"])) {
    console.log(
      "Usage: node audit-sqlite-schema.mjs [--root <dir>] --migrations-dir <dir> [--rust-src-dir <dir>] [--since-version <n>] [--upgrades-test <file> --upgrade-pattern <tpl>] [--format text|json]",
    );
    process.exit(values.help ? 0 : 2);
  }
  if (values.format !== "text" && values.format !== "json") {
    console.error(`Unsupported format: ${values.format}`);
    process.exit(2);
  }
  if (values["upgrades-test"] && !values["upgrade-pattern"]) {
    console.error("--upgrades-test requires explicit --upgrade-pattern (e.g. 'upgrade_from_v{prev}')");
    process.exit(2);
  }
  const sinceVersion = values["since-version"] ? Number(values["since-version"]) : 0;
  if (values["since-version"] && !Number.isInteger(sinceVersion)) {
    console.error(`Invalid --since-version: ${values["since-version"]}`);
    process.exit(2);
  }

  const result = runSqliteSchemaAudit({
    root: values.root,
    migrationsDir: values["migrations-dir"],
    rustSrcDir: values["rust-src-dir"],
    sinceVersion,
    upgradesTest: values["upgrades-test"],
    upgradePattern: values["upgrade-pattern"],
  });

  if (values.format === "json") {
    console.log(JSON.stringify(result, null, 2));
  } else {
    for (const warning of result.warnings) console.warn(`Warning: ${warning}`);
    if (result.findings.length > 0) {
      console.error(`SQLite schema audit failed with ${result.findings.length} finding(s):`);
      for (const item of result.findings) console.error(`  - [${item.rule}] ${item.file}: ${item.message}`);
    } else {
      console.log(`SQLite schema audit passed (${result.checkedMigrations} migration(s)).`);
    }
  }
  process.exit(result.findings.length > 0 ? 1 : 0);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
