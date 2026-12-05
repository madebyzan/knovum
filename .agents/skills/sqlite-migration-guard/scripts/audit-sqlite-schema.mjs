import path from "node:path";

import { isMainModule, parseCliArgs, printJson } from "./lib/cli.mjs";
import { auditMigrations } from "./lib/migration-rules.mjs";
import { auditRustRawSql } from "./lib/raw-sql.mjs";

export function runSqliteSchemaAudit(options) {
  const root = path.resolve(options.root ?? ".");
  const findings = [];
  const warnings = [];
  let checkedMigrations = 0;
  if (options.migrationsDir) {
    checkedMigrations = auditMigrations({
      root,
      migrationsDirRel: options.migrationsDir,
      options,
      findings,
      warnings,
      seenVersions: new Map(),
      virtualTables: new Set(),
    });
  }
  const rustSrc = options.rustSrcDir ?? options.srcDir;
  if (rustSrc) auditRustRawSql(root, rustSrc, findings);
  return { checkedMigrations, findings, warnings };
}

const CLI_OPTIONS = {
  root: { type: "string", default: "." },
  "migrations-dir": { type: "string" },
  "rust-src-dir": { type: "string" },
  "since-version": { type: "string" },
  "upgrades-test": { type: "string" },
  "upgrade-pattern": { type: "string" },
  format: { type: "string", default: "text" },
  help: { type: "boolean", default: false },
};

const HELP_TEXT =
  "Usage: node audit-sqlite-schema.mjs [--root <dir>] --migrations-dir <dir> [--rust-src-dir <dir>] [--since-version <n>] [--upgrades-test <file> --upgrade-pattern <tpl>] [--format text|json]";

function enforceSchemaCliUsage(values) {
  if (values.help || (!values["migrations-dir"] && !values["rust-src-dir"])) {
    console.log(HELP_TEXT);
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
}

function resolveSinceVersion(raw) {
  if (!raw) return 0;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed)) {
    console.error(`Invalid --since-version: ${raw}`);
    process.exit(2);
  }
  return parsed;
}

function reportSchemaAudit(result) {
  for (const warning of result.warnings) console.warn(`Warning: ${warning}`);
  if (result.findings.length > 0) {
    console.error(`SQLite schema audit failed with ${result.findings.length} finding(s):`);
    for (const item of result.findings) console.error(`  - [${item.rule}] ${item.file}: ${item.message}`);
  } else {
    console.log(`SQLite schema audit passed (${result.checkedMigrations} migration(s)).`);
  }
}

function main() {
  const values = parseCliArgs(CLI_OPTIONS);
  enforceSchemaCliUsage(values);
  const result = runSqliteSchemaAudit({
    root: values.root,
    migrationsDir: values["migrations-dir"],
    rustSrcDir: values["rust-src-dir"],
    sinceVersion: resolveSinceVersion(values["since-version"]),
    upgradesTest: values["upgrades-test"],
    upgradePattern: values["upgrade-pattern"],
  });
  if (values.format === "json") printJson(result);
  else reportSchemaAudit(result);
  process.exit(result.findings.length > 0 ? 1 : 0);
}

if (isMainModule(import.meta.url)) main();
