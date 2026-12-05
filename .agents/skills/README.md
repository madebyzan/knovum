# Portable Engineering Agent Skills

This directory contains self-contained, zero-dependency Agent Skills distilled from production engineering practices. Each skill directory is independently portable: copy any single folder under `.agents/skills/<skill-name>/` into another repository and use it immediately.

## Catalog

### Layer 1 — Universal Engineering Skills

| Skill | Purpose | Deterministic Scripts |
| ----- | ------- | --------------------- |
| [`architecture-guardrails`](./architecture-guardrails/SKILL.md) | Module layering, feature isolation, naming hygiene, file-size budgets, Rust/Python layout invariants | `audit-frontend-structure.mjs`, `audit-file-budget.mjs`, `audit-module-layout.mjs` |
| [`docs-integrity-guard`](./docs-integrity-guard/SKILL.md) | Broken relative links, stale backtick code paths, retired terminology regressions | `check-docs-integrity.mjs` |
| [`ci-quality-pipeline`](./ci-quality-pipeline/SKILL.md) | Cross-platform phased fail-fast check runner, GitHub Actions determinism & caching audit | `run-phased-checks.mjs`, `audit-github-workflows.mjs` |
| [`dependency-supply-chain`](./dependency-supply-chain/SKILL.md) | OSS-first selection, banned packages, exact pins, version-family alignment, `deny.toml` reasons, license parity | `audit-dep-policy.mjs` |

### Layer 2 — Stack-Specific Engineering Skills

| Skill | Target Stack | Deterministic Scripts |
| ----- | ------------ | --------------------- |
| [`tauri-desktop-hardening`](./tauri-desktop-hardening/SKILL.md) | Tauri 2 + Rust desktop apps | `audit-tauri-security.mjs`, `audit-tauri-commands.mjs` |
| [`sqlite-migration-guard`](./sqlite-migration-guard/SKILL.md) | SQLite / SQLx databases | `check-migration-immutability.mjs`, `audit-sqlite-schema.mjs` |
| [`i18n-catalog-governance`](./i18n-catalog-governance/SKILL.md) | Multi-locale JSON frontend catalogs & locale-decoupled test selectors | `audit-i18n-catalog.mjs`, `audit-test-selectors.mjs` |

## Portability & Design Contract

- **Self-contained**: zero shared `_shared/` dependencies across skills; zero third-party npm/PyPI dependencies (Node.js ≥22 built-ins and optional Python ≥3.11 stdlib only).
- **Read-only by default**: every audit script exits `0` (pass), `1` (findings), or `2` (invalid args/config) and supports `--format text|json`.
- **Progressive context loading**: each `SKILL.md` stays concise and points to `references/` and `assets/` on demand.

## Running all skill self-tests

```bash
node --test ".agents/skills/*/tests/*.test.mjs"
```
