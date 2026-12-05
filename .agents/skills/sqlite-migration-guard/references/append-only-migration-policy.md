# Append-Only SQLite Migration Policy

Load this reference when adding CI migration freeze checks, FTS5 triggers, or schema upgrade tests.

## 1. Why shipped migrations are immutable

Migration runners like SQLx store the checksum of every applied migration file inside `_sqlx_migrations`. Editing, renaming, or deleting a shipped `.sql` file causes existing users' databases to fail checksum validation on startup.

Rules:

- Once a migration ships in a release, treat it as frozen forever.
- Every schema change is a new numbered migration (`0002_...`, `0003_...`).
- Unreleased work on a single feature branch may squash into one new migration before release, but never alter migrations already on the release branch.

## 2. CI gate using `git merge-base`

Compare against the PR's fork point (`git merge-base $BASE_SHA $HEAD_SHA`), not the base branch tip:

- A PR that simply lags behind a newer migration on `main` is behind, not guilty.
- `check-migration-immutability.mjs` implements this exact check with `--diff-filter=MDR` (Modified, Deleted, Renamed) and requires `fetch-depth: 0` in `actions/checkout`.

## 3. Guarded FTS5 update triggers

An unguarded `AFTER UPDATE ON items` trigger that writes to an FTS5 virtual table fires on every touch to `updated_at`, cursor position, or UI metadata—causing heavy write amplification and lock contention.

Always narrow the trigger:

```sql
CREATE TRIGGER items_fts_au
AFTER UPDATE OF title, body ON items
WHEN OLD.title IS NOT NEW.title OR OLD.body IS NOT NEW.body
BEGIN
  -- delete old FTS entry & insert new FTS entry
END;
```

## 4. Upgrade regression tests

Maintain an `upgrades` test suite that initializes a database at every shipped baseline (`shipped(N)`), inserts realistic legacy rows, runs the full migrator to latest, and asserts both data integrity and current validator acceptance.
