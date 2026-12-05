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

function auditMigrations(root, migrationsDirRel, options, findings) {
  const dir = path.resolve(root, migrationsDirRel);
  if (!fs.existsSync(dir)) {
    findings.push({ file: migrationsDirRel, rule: "missing-migrations-dir", message: `not found: ${migrationsDirRel}` });
    return 0;
  }

  const sqlFiles = fs.readdirSync(dir).filter((name) => name.endsWith(".sql")).sort();
  const seenVersions = new Map();
  const virtualTables = new Set();
  const parsedFiles = [];

  for (const name of sqlFiles) {
    const rel = `${migrationsDirRel}/${name}`;
    const versionMatch = name.match(/^(\d+)_/u);
    if (!versionMatch) {
      findings.push({ file: rel, rule: "migration-numeric-prefix", message: "migration filename must start with `<digits>_`" });
    } else {
      const version = Number(versionMatch[1]);
      if (seenVersions.has(version)) {
        findings.push({
          file: rel,
          rule: "duplicate-migration-version",
          message: `duplicate migration version ${version} (also used by ${seenVersions.get(version)})`,
        });
      } else {
        seenVersions.set(version, name);
      }
    }

    const cleaned = stripSqlComments(fs.readFileSync(path.join(dir, name), "utf8"));
    for (const match of cleaned.matchAll(/CREATE\s+VIRTUAL\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([A-Za-z0-9_"`[\]]+)/giu)) {
      virtualTables.add(match[1].replace(/["`[\]]/gu, ""));
    }
    parsedFiles.push({ name, rel, version: versionMatch ? Number(versionMatch[1]) : null, cleaned });
  }

  const triggerPattern = /CREATE\s+TRIGGER\s+(?:IF\s+NOT\s+EXISTS\s+)?([A-Za-z0-9_"`[\]]+)([\s\S]*?)\bEND\s*;/giu;
  for (const { rel, cleaned } of parsedFiles) {
    for (const match of cleaned.matchAll(triggerPattern)) {
      const triggerName = match[1].replace(/["`[\]]/gu, "");
      const body = match[2];
      const upper = body.replace(/\s+/gu, " ").toUpperCase();
      if (!upper.includes("AFTER UPDATE")) continue;
      const touchesVirtual = [...virtualTables].some((vt) => body.includes(vt));
      if (!touchesVirtual) continue;
      if (!upper.includes("UPDATE OF ") && !upper.includes(" WHEN ")) {
        findings.push({
          file: rel,
          rule: "unguarded-fts-update-trigger",
          message: `trigger "${triggerName}" updates a virtual table on AFTER UPDATE without UPDATE OF or WHEN guard`,
        });
      }
    }
  }

  if (options.upgradesTest) {
    const testPath = path.resolve(root, options.upgradesTest);
    if (!fs.existsSync(testPath)) {
      findings.push({ file: options.upgradesTest, rule: "missing-upgrades-test", message: `upgrades test not found` });
    } else {
      const testSrc = fs.readFileSync(testPath, "utf8");
      const patternTemplate = options.upgradePattern ?? "shipped({prev})";
      const exempt = new Set(options.exemptVersions ?? []);
      for (const { name, rel, version } of parsedFiles) {
        if (!version || version <= 1 || exempt.has(version)) continue;
        const marker = patternTemplate.replace("{prev}", String(version - 1));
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

function auditRawSql(root, srcDirRel, findings) {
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
  const checkedMigrations = options.migrationsDir
    ? auditMigrations(root, options.migrationsDir, options, findings)
    : 0;
  if (options.srcDir) auditRawSql(root, options.srcDir, findings);
  return { checkedMigrations, findings };
}

function main() {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        root: { type: "string", default: "." },
        "migrations-dir": { type: "string" },
        "src-dir": { type: "string" },
        "upgrades-test": { type: "string" },
        "upgrade-pattern": { type: "string", default: "shipped({prev})" },
        format: { type: "string", default: "text" },
        help: { type: "boolean", default: false },
      },
      strict: true,
    }));
  } catch (error) {
    console.error(`Argument error: ${error.message}`);
    process.exit(2);
  }
  if (values.help || (!values["migrations-dir"] && !values["src-dir"])) {
    console.log(
      "Usage: node audit-sqlite-schema.mjs [--root <dir>] --migrations-dir <dir> [--src-dir <dir>] [--upgrades-test <file>] [--format text|json]",
    );
    process.exit(values.help ? 0 : 2);
  }

  const result = runSqliteSchemaAudit({
    root: values.root,
    migrationsDir: values["migrations-dir"],
    srcDir: values["src-dir"],
    upgradesTest: values["upgrades-test"],
    upgradePattern: values["upgrade-pattern"],
  });

  if (values.format === "json") {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.findings.length > 0) {
    console.error(`SQLite schema audit failed with ${result.findings.length} finding(s):`);
    for (const item of result.findings) console.error(`  - [${item.rule}] ${item.file}: ${item.message}`);
  } else {
    console.log(`SQLite schema audit passed (${result.checkedMigrations} migration(s)).`);
  }
  process.exit(result.findings.length > 0 ? 1 : 0);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
