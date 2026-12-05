import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { runSqliteSchemaAudit } from "../scripts/audit-sqlite-schema.mjs";
import { checkMigrationImmutability } from "../scripts/check-migration-immutability.mjs";

function git(cwd, args) {
  const res = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.equal(res.status, 0, `git ${args.join(" ")} failed: ${res.stderr}`);
  return res.stdout.trim();
}

test("check-migration-immutability allows new migrations and rejects edits to shipped ones", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sqlite-mig-git-"));
  try {
    git(dir, ["init", "-b", "main"]);
    git(dir, ["config", "user.name", "Test"]);
    git(dir, ["config", "user.email", "test@example.com"]);
    fs.mkdirSync(path.join(dir, "db/migrations"), { recursive: true });
    fs.writeFileSync(path.join(dir, "db/migrations/0001_init.sql"), "CREATE TABLE t (id INTEGER PRIMARY KEY);\n");
    git(dir, ["add", "."]);
    git(dir, ["commit", "-m", "init"]);

    git(dir, ["checkout", "-b", "feature"]);
    fs.writeFileSync(path.join(dir, "db/migrations/0002_add_col.sql"), "ALTER TABLE t ADD COLUMN name TEXT;\n");
    git(dir, ["add", "."]);
    git(dir, ["commit", "-m", "add 0002"]);

    const okResult = checkMigrationImmutability({
      root: dir,
      base: "main",
      head: "HEAD",
      globs: ["db/migrations/*.sql"],
    });
    assert.equal(okResult.ok, true);
    assert.equal(okResult.errorCode, 0);

    fs.writeFileSync(path.join(dir, "db/migrations/0001_init.sql"), "CREATE TABLE t (id TEXT PRIMARY KEY);\n");
    git(dir, ["add", "."]);
    git(dir, ["commit", "-m", "mutate shipped 0001"]);

    const badResult = checkMigrationImmutability({
      root: dir,
      base: "main",
      head: "HEAD",
      globs: ["db/migrations/*.sql"],
    });
    assert.equal(badResult.ok, false);
    assert.equal(badResult.errorCode, 1);
    assert.deepEqual(badResult.changedMigrations, ["db/migrations/0001_init.sql"]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("audit-sqlite-schema catches unguarded FTS update triggers, duplicate versions, and raw_sql", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sqlite-schema-test-"));
  try {
    fs.mkdirSync(path.join(dir, "migrations"), { recursive: true });
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "migrations/0001_init.sql"),
      [
        "CREATE VIRTUAL TABLE docs_fts USING fts5(title);",
        "CREATE TRIGGER bad_au AFTER UPDATE ON docs BEGIN INSERT INTO docs_fts(title) VALUES (NEW.title); END;",
        "CREATE TRIGGER good_au AFTER UPDATE OF title ON docs BEGIN INSERT INTO docs_fts(title) VALUES (NEW.title); END;",
      ].join("\n"),
    );
    fs.writeFileSync(path.join(dir, "migrations/0001_dup.sql"), "SELECT 1;\n");
    fs.writeFileSync(path.join(dir, "src/repo.rs"), "pub fn run() { let _ = sqlx::raw_sql(\"SELECT 1\"); }\n");

    const result = runSqliteSchemaAudit({ root: dir, migrationsDir: "migrations", srcDir: "src" });
    const rules = new Set(result.findings.map((f) => f.rule));
    assert.ok(rules.has("duplicate-migration-version"));
    assert.ok(rules.has("unguarded-fts-update-trigger"));
    assert.ok(rules.has("no-raw-sql"));
    assert.equal(result.findings.some((f) => f.message.includes("good_au")), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
