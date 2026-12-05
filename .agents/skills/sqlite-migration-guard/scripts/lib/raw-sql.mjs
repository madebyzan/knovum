import fs from "node:fs";
import path from "node:path";

import { plainFinding } from "./findings.mjs";
import { toPosix } from "./path-format.mjs";

const SKIPPED_RAW_SQL_DIRS = new Set(["tests", "migrations", "target"]);

function isNonTestRsFile(name) {
  return name.endsWith(".rs") && !name.endsWith("tests.rs") && !name.endsWith("_tests.rs");
}

function checkRawSqlUsage(ctx, full) {
  const cleaned = fs
    .readFileSync(full, "utf8")
    .replace(/\/\*[\s\S]*?\*\//gu, " ")
    .replace(/\/\/[^\n]*/gu, " ");
  if (!cleaned.includes("sqlx::raw_sql")) return;
  ctx.findings.push(
    plainFinding(
      toPosix(ctx.root, full),
      "no-raw-sql",
      "non-test sqlx::raw_sql is forbidden; use parameterized sqlx::query",
    ),
  );
}

function walkRawSql(ctx, current) {
  for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
    const full = path.join(current, entry.name);
    if (entry.isDirectory()) {
      const skipped = entry.name.startsWith(".") || SKIPPED_RAW_SQL_DIRS.has(entry.name);
      if (!skipped) walkRawSql(ctx, full);
      continue;
    }
    if (isNonTestRsFile(entry.name)) checkRawSqlUsage(ctx, full);
  }
}

export function auditRustRawSql(root, srcDirRel, findings) {
  const dir = path.resolve(root, srcDirRel);
  if (!fs.existsSync(dir)) return;
  walkRawSql({ root, findings }, dir);
}
