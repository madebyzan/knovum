import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { runSqliteSchemaAudit } from "../scripts/audit-sqlite-schema.mjs";
import { checkMigrationImmutability } from "../scripts/check-migration-immutability.mjs";

const immutabilityScript = fileURLToPath(
  new URL("../scripts/check-migration-immutability.mjs", import.meta.url),
);
const schemaScript = fileURLToPath(new URL("../scripts/audit-sqlite-schema.mjs", import.meta.url));

function git(cwd, args) {
  const res = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.equal(res.status, 0, `git ${args.join(" ")} failed: ${res.stderr}`);
  return res.stdout.trim();
}

test("check-migration-immutability catches uncommitted and committed edits on both flat and nested Diesel migrations", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sqlite-mig-git-"));
  try {
    git(dir, ["init", "-b", "main"]);
    git(dir, ["config", "user.name", "Test"]);
    git(dir, ["config", "user.email", "test@example.com"]);
    fs.mkdirSync(path.join(dir, "migrations/0001_diesel"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "migrations/0001_init.sql"),
      "CREATE TABLE t (id INTEGER PRIMARY KEY);\n",
    );
    fs.writeFileSync(
      path.join(dir, "migrations/0001_diesel/up.sql"),
      "CREATE TABLE d (id INTEGER PRIMARY KEY);\n",
    );
    git(dir, ["add", "."]);
    git(dir, ["commit", "-m", "init"]);

    git(dir, ["checkout", "-b", "feature"]);
    fs.writeFileSync(path.join(dir, "migrations/0002_add_col.sql"), "ALTER TABLE t ADD COLUMN name TEXT;\n");
    git(dir, ["add", "."]);
    git(dir, ["commit", "-m", "add 0002"]);

    assert.equal(checkMigrationImmutability({ root: dir, base: "main" }).ok, true);

    // Uncommitted edit to nested Diesel migration must be caught.
    fs.writeFileSync(
      path.join(dir, "migrations/0001_diesel/up.sql"),
      "CREATE TABLE d (id TEXT PRIMARY KEY);\n",
    );
    const nestedBad = checkMigrationImmutability({ root: dir, base: "main" });
    assert.equal(nestedBad.ok, false);
    assert.deepEqual(nestedBad.changedMigrations, ["migrations/0001_diesel/up.sql"]);

    // Committed edit is caught in --committed-only mode too.
    fs.writeFileSync(path.join(dir, "migrations/0001_init.sql"), "CREATE TABLE t (id TEXT PRIMARY KEY);\n");
    git(dir, ["add", "."]);
    git(dir, ["commit", "-m", "mutate shipped migrations"]);
    const committedBad = checkMigrationImmutability({
      root: dir,
      base: "main",
      head: "HEAD",
      includeWorkingTree: false,
    });
    assert.equal(committedBad.ok, false);
    assert.deepEqual(committedBad.changedMigrations, [
      "migrations/0001_diesel/up.sql",
      "migrations/0001_init.sql",
    ]);

    const badFmt = spawnSync(process.execPath, [immutabilityScript, "--root", dir, "--format", "xml"], {
      encoding: "utf8",
    });
    assert.equal(badFmt.status, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("audit-sqlite-schema replays DROP TRIGGER, handles CASE..END, and supports nested Diesel up.sql directories", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sqlite-schema-test-"));
  try {
    fs.mkdirSync(path.join(dir, "migrations/0001_init"), { recursive: true });
    fs.mkdirSync(path.join(dir, "migrations/0002_fix"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "migrations/0001_init/up.sql"),
      [
        "CREATE VIRTUAL TABLE docs_fts USING fts5(title);",
        "CREATE TRIGGER legacy_au AFTER UPDATE ON docs BEGIN INSERT INTO docs_fts(title) VALUES (NEW.title); END;",
      ].join("\n"),
    );
    fs.writeFileSync(
      path.join(dir, "migrations/0002_fix/up.sql"),
      [
        "DROP TRIGGER IF EXISTS legacy_au;",
        "CREATE TRIGGER legacy_au AFTER UPDATE OF title ON docs BEGIN",
        "  INSERT INTO docs_fts(title) VALUES (CASE WHEN NEW.title = '' THEN 'empty' ELSE NEW.title END);",
        "END;",
      ].join("\n"),
    );

    const fixed = runSqliteSchemaAudit({ root: dir, migrationsDir: "migrations" });
    assert.equal(fixed.checkedMigrations, 2);
    assert.deepEqual(fixed.findings, []);

    fs.writeFileSync(
      path.join(dir, "migrations/0003_bad.sql"),
      "CREATE TRIGGER unguarded_au AFTER UPDATE ON docs BEGIN INSERT INTO docs_fts(title) VALUES (NEW.title); END;\n",
    );
    const broken = runSqliteSchemaAudit({ root: dir, migrationsDir: "migrations" });
    assert.equal(broken.findings.length, 1);
    assert.equal(broken.findings[0].rule, "unguarded-fts-update-trigger");

    const badFmt = spawnSync(
      process.execPath,
      [schemaScript, "--root", dir, "--migrations-dir", "migrations", "--format", "yaml"],
      { encoding: "utf8" },
    );
    assert.equal(badFmt.status, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("audit-sqlite-schema catches duplicate versions, raw_sql, and explicit upgrade-pattern gaps", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sqlite-schema-extra-"));
  try {
    fs.mkdirSync(path.join(dir, "migrations"), { recursive: true });
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.writeFileSync(path.join(dir, "migrations/0001_init.sql"), "SELECT 1;\n");
    fs.writeFileSync(path.join(dir, "migrations/0001_dup.sql"), "SELECT 1;\n");
    fs.writeFileSync(path.join(dir, "migrations/0002_next.sql"), "SELECT 2;\n");
    fs.writeFileSync(path.join(dir, "src/repo.rs"), 'pub fn run() { let _ = sqlx::raw_sql("SELECT 1"); }\n');
    fs.writeFileSync(path.join(dir, "upgrades.rs"), "// missing marker\n");

    const result = runSqliteSchemaAudit({
      root: dir,
      migrationsDir: "migrations",
      rustSrcDir: "src",
      upgradesTest: "upgrades.rs",
      upgradePattern: "upgrade_from_v{prev}",
    });
    const rules = new Set(result.findings.map((f) => f.rule));
    assert.ok(rules.has("duplicate-migration-version"));
    assert.ok(rules.has("no-raw-sql"));
    assert.ok(rules.has("missing-upgrade-coverage"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
