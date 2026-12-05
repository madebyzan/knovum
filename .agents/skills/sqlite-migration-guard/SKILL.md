---
name: sqlite-migration-guard
description: Enforce append-only SQLite migration immutability (including uncommitted working-tree edits across flat or nested migrations), surviving FTS5 trigger update guards, optional upgrade-test coverage, and optional Rust SQLx raw_sql checks. Use when adding or reviewing SQLite/SQLx/Diesel migrations, modifying database triggers or foreign keys, or setting up CI migration freeze gates. Do not use for pre-release disposable prototypes or non-relational datastores.
compatibility: Requires Node.js >= 20 and git
---

# SQLite Migration & Schema Guard

Protect existing user databases by freezing shipped migrations, verifying surviving FTS triggers without contradicting immutable history, and validating upgrade paths.

## When to use

- Adding a new SQLite/SQLx/Diesel migration to a shipped application.
- Reviewing PRs or local working-tree edits touching `migrations/*.sql`, `migrations/*/up.sql`, or FTS5 triggers.
- Setting up a CI gate that rejects retroactive edits to already-shipped migrations.

## When NOT to use

- Unreleased prototypes where wiping local databases is still acceptable.
- NoSQL or document-only stores.

## Deterministic checks (run first)

1. **Shipped migration immutability check** (uses `git merge-base` and checks **both committed and uncommitted working-tree/staged edits** by default):

   ```bash
   node .agents/skills/sqlite-migration-guard/scripts/check-migration-immutability.mjs --root . --base origin/main --format json
   ```

   Pass `--committed-only` in CI when comparing an explicit `--base <sha> --head <sha>` commit range.

2. **SQLite schema & trigger hygiene check** (read-only):

   ```bash
   node .agents/skills/sqlite-migration-guard/scripts/audit-sqlite-schema.mjs --root . --migrations-dir path/to/migrations --format json
   ```

   Checks:
   - Numeric version prefixes and uniqueness across flat (`0001_init.sql`) or nested (`0001_init/up.sql`) migration layouts.
   - Replays `CREATE TRIGGER` and `DROP TRIGGER` in migration version order so **only surviving triggers** are audited for missing `UPDATE OF` / `WHEN` guards on virtual-table `AFTER UPDATE` triggers (fixing a legacy trigger via `DROP` + `CREATE` in a newer migration passes cleanly).
   - Optional `--rust-src-dir <dir>`: flags non-test `sqlx::raw_sql` calls in Rust code.
   - Optional `--upgrades-test <file> --upgrade-pattern <template>` (e.g. `upgrade_from_v{prev}`): verifies post-baseline migrations have matching upgrade test markers.

## Core migration rules

1. **Append-only once shipped**: never modify, rename, or delete a released `.sql` file—append the next numbered migration.
2. **Never ask users to delete their database**: repair legacy or intermediate states with a forward migration and test upgrading from the previous shipped version.
3. **Preserve explicit delete semantics**: child tables tied to a parent scope should declare explicit `ON DELETE CASCADE` or `ON DELETE RESTRICT` behavior verified in tests.

## On-demand resources

- Read `references/append-only-migration-policy.md` for GitHub Actions CI setup, guarded FTS5 trigger examples, and upgrade-test design.
