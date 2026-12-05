import fs from "node:fs";
import path from "node:path";

import { plainFinding } from "./findings.mjs";
import {
  collectVirtualTables,
  discoverMigrationFiles,
  parseTriggersFromSql,
  stripSqlComments,
} from "./sql-parser.mjs";

function recordVersion(ctx, migrationFile) {
  const versionMatch = migrationFile.versionSource.match(/^(\d+)[_-]/u);
  const version = versionMatch ? Number(versionMatch[1]) : null;
  if (!versionMatch) {
    ctx.findings.push(
      plainFinding(
        migrationFile.rel,
        "migration-numeric-prefix",
        "migration name must start with `<digits>_` or `<digits>-`",
      ),
    );
    return null;
  }
  if (ctx.seenVersions.has(version)) {
    ctx.findings.push(
      plainFinding(
        migrationFile.rel,
        "duplicate-migration-version",
        `duplicate migration version ${version} (also used by ${ctx.seenVersions.get(version)})`,
      ),
    );
    return version;
  }
  ctx.seenVersions.set(version, migrationFile.name);
  return version;
}

function parseMigrationFiles(ctx, sqlFiles) {
  const parsedFiles = [];
  for (const { name, versionSource, rel, full } of sqlFiles) {
    const version = recordVersion(ctx, { name, versionSource, rel });
    const cleaned = stripSqlComments(fs.readFileSync(full, "utf8"));
    collectVirtualTables(cleaned, ctx.virtualTables);
    parsedFiles.push({ name, rel, version, cleaned });
  }
  return parsedFiles.toSorted((a, b) => (a.version ?? 0) - (b.version ?? 0));
}

function collectActiveTriggers(parsedFiles) {
  const activeTriggers = new Map();
  for (const item of parsedFiles) {
    parseTriggersFromSql(item.cleaned, item.rel, item.version, activeTriggers);
  }
  return activeTriggers;
}

function checkFtsTriggerGuard(ctx, trigger) {
  const headerUpper = trigger.header.replace(/\s+/gu, " ").toUpperCase();
  if (!headerUpper.includes("AFTER UPDATE")) return;
  const bodyLower = trigger.body.toLowerCase();
  const touchesVirtual = [...ctx.virtualTables].some((vt) => new RegExp(`\\b${vt}\\b`, "u").test(bodyLower));
  if (!touchesVirtual) return;
  if (headerUpper.includes("UPDATE OF ") || headerUpper.includes(" WHEN ")) return;
  ctx.findings.push(
    plainFinding(
      trigger.file,
      "unguarded-fts-update-trigger",
      `surviving trigger "${trigger.name}" updates a virtual table on AFTER UPDATE without UPDATE OF or WHEN guard`,
    ),
  );
}

function auditFtsTriggers(ctx, activeTriggers) {
  const sinceVersion = ctx.options.sinceVersion ?? 0;
  for (const trigger of activeTriggers.values()) {
    if (sinceVersion > 0 && (trigger.version ?? 0) < sinceVersion) continue;
    checkFtsTriggerGuard(ctx, trigger);
  }
}

function auditUpgradeCoverage(ctx, parsedFiles) {
  const { options } = ctx;
  if (!options.upgradesTest || !options.upgradePattern) return;
  const testPath = path.resolve(ctx.root, options.upgradesTest);
  if (!fs.existsSync(testPath)) {
    ctx.findings.push(
      plainFinding(options.upgradesTest, "missing-upgrades-test", "upgrades test file not found"),
    );
    return;
  }
  const testSrc = fs.readFileSync(testPath, "utf8");
  const exempt = new Set(options.exemptVersions ?? []);
  for (const { name, rel, version } of parsedFiles) {
    if (!version || version <= 1 || exempt.has(version)) continue;
    const marker = options.upgradePattern.replace("{prev}", String(version - 1));
    if (testSrc.includes(marker)) continue;
    ctx.findings.push(
      plainFinding(
        rel,
        "missing-upgrade-coverage",
        `migration ${name} is missing upgrade test marker "${marker}" in ${options.upgradesTest}`,
      ),
    );
  }
}

export function auditMigrations(ctx) {
  const dir = path.resolve(ctx.root, ctx.migrationsDirRel);
  if (!fs.existsSync(dir)) {
    ctx.findings.push(
      plainFinding(ctx.migrationsDirRel, "missing-migrations-dir", `not found: ${ctx.migrationsDirRel}`),
    );
    return 0;
  }
  const sqlFiles = discoverMigrationFiles(dir, ctx.migrationsDirRel);
  if (sqlFiles.length === 0) {
    ctx.warnings.push(`No .sql migrations discovered under ${ctx.migrationsDirRel}`);
    return 0;
  }
  const parsedFiles = parseMigrationFiles(ctx, sqlFiles);
  const activeTriggers = collectActiveTriggers(parsedFiles);
  auditFtsTriggers(ctx, activeTriggers);
  auditUpgradeCoverage(ctx, parsedFiles);
  return sqlFiles.length;
}
