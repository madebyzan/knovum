# Contributing to Knovum

Thank you for your interest in contributing to Knovum.

## Before you start

Read `AGENTS.md` for the project contract, hard red lines, and verification commands.

## Verification

Run the fast inner-loop check while iterating, and the full gate before opening a PR:

```bash
node scripts/checks/run.mjs fast
pnpm check
```

All architectural layering, naming, contract generation, Tauri capability, SQLite migration, and Python packaging invariants are enforced mechanically by `pnpm check`.
