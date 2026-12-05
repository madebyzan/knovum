---
name: sqlite-migration-guard
description: Enforce append-only SQLite migration immutability, FTS5 trigger update guards, upgrade-test coverage, and SQL injection hygiene. Use when adding or reviewing SQLite/SQLx migrations, modifying database triggers or foreign keys, or setting up CI migration freeze gates. Do not use for pre-release disposable prototypes or non-relational datastores.
---

# SQLite Migration & Schema Guard

Protect existing user databases by freezing shipped migrations, guarding FTS triggers, and verifying upgrade paths automatically.

## When to use

- Adding a new SQLite/SQLx migration to a shipped application.
- Reviewing PRs that touch `migrations/*.sql`, FTS5 triggers, foreign keys, or SQL query layers.
- Setting up a CI gate that rejects retroactive edits to already-shipped migrations.

## When NOT to use

- Unreleased prototypes where wiping local databases is still acceptable.
- NoSQL or document-only stores.

## Deterministic checks (run first)

1. **Shipped migration immutability check** (uses `git merge-base` so branches behind `main` are not falsely blamed):

   ```bash
   node .agents/skills/sqlite-migration-guard/scripts/check-migration-immutability.mjs --root . --base origin/main --head HEAD --glob "src-tauri/src/**/migrations/*.sql" --format json
   ```

2. **SQLite schema & query hygiene check** (read-only):

   ```bash
   node .agents/skills/sqlite-migration-guard/scripts/audit-sqlite-schema.mjs --root . --migrations-dir path/to/migrations --src-dir path/to/src --format json
   ```

   Checks:
   - Unique, strictly sequential numeric prefixes on migration files.
   - FTS / virtual-table `AFTER UPDATE` triggers declare `UPDATE OF ...` or `WHEN ...` column guards so unrelated row updates never re-index full-text tables.
   - Optional scan for non-test `sqlx::raw_sql` usage in Rust source files.
   - Optional verification that post-baseline migrations are covered by upgrade tests (`--upgrades-test`).

## Core migration rules

1. **Append-only once shipped**: a shipped migration checksum is recorded in user databases (`_sqlx_migrations`). Never modify, rename, or delete a released `.sql` file—always append the next numbered migration.
2. **Never ask users to delete their database**: repair intermediate or legacy states with a forward migration and test upgrading from the previous shipped version.
3. **Preserve explicit delete semantics**: child tables tied to a parent scope should declare `ON DELETE CASCADE` (or explicitly documented `ON DELETE RESTRICT` when data integrity requires it) and be tested against `pragma_foreign_key_list`.

## On-demand resources

- Read `references/append-only-migration-policy.md` for GitHub Actions CI setup, FTS trigger design, and upgrade-test patterns.
