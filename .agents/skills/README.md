# Portable Engineering Agent Skills

This directory contains 4 self-contained, zero-dependency Agent Skills distilled from production engineering practices. Copy any single skill folder under `.agents/skills/<skill-name>/` into another repository to reuse it independently.

## Catalog

| Skill                                                           | Scope                                                                                                                                                    | Deterministic Scripts                                                                                          |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| [`sqlite-migration-guard`](./sqlite-migration-guard/SKILL.md)   | SQLite / SQLx / Diesel: append-only migration freeze (working-tree + committed, flat or nested), surviving FTS5 trigger guard, upgrade checks            | `check-migration-immutability.mjs`, `audit-sqlite-schema.mjs`                                                  |
| [`tauri-desktop-hardening`](./tauri-desktop-hardening/SKILL.md) | Tauri 2 + Rust desktop apps: CSP (string/object/null) & capability hardening, OS-crate target gating, WebView2 async deadlock guard, secrets & packaging | `audit-tauri-security.mjs`, `audit-tauri-commands.mjs`                                                         |
| [`i18n-catalog-governance`](./i18n-catalog-governance/SKILL.md) | Multi-locale JSON catalogs (`vue-i18n`-style `{var}` & pipe plurals): single-file or nested layouts, BCP-47 casing, plurals, dead keys                   | `audit-i18n-catalog.mjs`                                                                                       |
| [`architecture-guardrails`](./architecture-guardrails/SKILL.md) | Universal: layering, cycle-breaking, naming anti-entropy, file budgets, Rust/Python layout, post-refactor doc link/glossary integrity                    | `audit-frontend-structure.mjs`, `audit-file-budget.mjs`, `audit-module-layout.mjs`, `check-docs-integrity.mjs` |

## Portability & Design Contract

- **Self-contained**: zero cross-skill `_shared/` dependencies; zero third-party npm/PyPI dependencies (Node.js >= 20 built-ins, optional `git` and Python >= 3.11 stdlib).
- **Non-dogmatic defaults**: universal checks avoid breaking standard framework conventions (React `.tsx` PascalCase, Python `__init__.py` re-exports, Rust 2018 module style); stricter conventions are surfaced as `warn` or opt-in via `--preset strict-modular` / `--strict`.
- **Read-only by default**: audit scripts exit `0` (pass), `1` (errors), or `2` (invalid args/config/format) and support `--format text|json`.
- **Progressive context loading**: each `SKILL.md` stays concise (`<= 80` lines) with `references/` and `assets/` loaded on demand.
- **Repo-gate relationship**: `scripts/checks/` consumes `architecture-guardrails` engines (frontend structure, docs integrity) so each rule has one mechanism owner. `i18n-catalog-governance` is deliberately NOT wired into `scripts/checks/` — the repo's own gate in `src/foundation/i18n/__tests__/` is contract-bound and strictly stronger (locale set from `preferenceLocales`, runtime vue-i18n plural selection, namespace collisions); wiring the skill in would create a second engine and a second camelCase exemption list drifting from `serializedValueMaps`. The skill stays a portable agent tool.

## Running all skill self-tests

```bash
node --test ".agents/skills/*/tests/*.test.mjs"
```
