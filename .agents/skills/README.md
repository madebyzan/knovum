# Portable Engineering Agent Skills

This directory contains 4 self-contained, zero-dependency Agent Skills distilled from production engineering practices. Copy any single skill folder under `.agents/skills/<skill-name>/` into another repository to reuse it independently.

## Catalog

| Skill | Scope | Deterministic Scripts |
| ----- | ----- | --------------------- |
| [`architecture-guardrails`](./architecture-guardrails/SKILL.md) | Universal: layering, cycle-breaking, naming anti-entropy, file budgets, Rust/Python layout, post-refactor doc link/glossary integrity | `audit-frontend-structure.mjs`, `audit-file-budget.mjs`, `audit-module-layout.mjs`, `check-docs-integrity.mjs` |
| [`tauri-desktop-hardening`](./tauri-desktop-hardening/SKILL.md) | Tauri 2 + Rust desktop apps: capability/CSP hardening, WebView2 async command deadlock guard, secrets & packaging | `audit-tauri-security.mjs`, `audit-tauri-commands.mjs` |
| [`sqlite-migration-guard`](./sqlite-migration-guard/SKILL.md) | SQLite / SQLx: append-only migration freeze (working-tree + committed), surviving FTS5 trigger guard, upgrade checks | `check-migration-immutability.mjs`, `audit-sqlite-schema.mjs` |
| [`i18n-catalog-governance`](./i18n-catalog-governance/SKILL.md) | Multi-locale frontends: single-file or nested JSON catalogs, plurals, dead keys, ratcheted locale-decoupled test selectors | `audit-i18n-catalog.mjs`, `audit-test-selectors.mjs` |

## Portability & Design Contract

- **Self-contained**: zero cross-skill `_shared/` dependencies; zero third-party npm/PyPI dependencies (Node.js >= 22 built-ins, optional `git` and Python >= 3.11 stdlib).
- **Non-dogmatic defaults**: universal checks avoid breaking standard framework conventions; stricter conventions are surfaced as `warn` or opt-in via `--preset strict-modular` / `--strict`.
- **Read-only by default**: audit scripts exit `0` (pass), `1` (errors), or `2` (invalid args/config) and support `--format text|json`.
- **Progressive context loading**: each `SKILL.md` stays concise (`<= 120` lines) with `references/` and `assets/` loaded on demand.

## Running all skill self-tests

```bash
node --test ".agents/skills/*/tests/*.test.mjs"
```
