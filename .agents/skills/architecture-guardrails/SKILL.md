---
name: architecture-guardrails
description: Enforce module layering, feature isolation, naming anti-entropy, file-size budgets, Rust/Python module layout, and post-refactor documentation integrity. Use when auditing architecture drift, refactoring monoliths, breaking circular dependencies, replacing cross-layer switches with registries, configuring dependency-cruiser/Oxlint/Knip boundaries, or verifying doc links and retired terminology after moving modules. Do not use for disposable prototypes or product ideation.
compatibility: Requires Node.js >= 20 (optional Python >= 3.11 for strict Python __init__.py AST checks)
---

# Architecture Guardrails

Keep module boundaries acyclic, naming domain-specific, files cohesive, and documentation synchronized with real source paths—without forcing one repository's conventions blindly onto every stack.

## When to use

- Auditing structural drift, catch-all junk drawers (`utils/`, `helpers/`, `common/`), generic UI names (`*Card.vue`, `*List.vue`, `*Manager.vue`), barrel `index.ts` files, or oversized source files.
- Breaking circular dependencies or designing frontend feature isolation and backend L0–L5 DAGs.
- Verifying Markdown relative links, backtick code paths, and retired aliases after refactoring directories or renaming concepts.

## When NOT to use

- Single-file scripts, disposable prototypes, or pure business-logic ideation.
- Tauri-specific security/WebView2 deadlocks (`tauri-desktop-hardening`), SQLite migrations (`sqlite-migration-guard`), or i18n catalogs (`i18n-catalog-governance`).

## Deterministic checks (run first)

All scripts are read-only and accept `--root`, `--config`, and `--format text|json` (exit `0` pass, `1` errors, `2` bad args/config):

1. **Frontend structure & naming anti-entropy**:

   ```bash
   node .agents/skills/architecture-guardrails/scripts/audit-frontend-structure.mjs --root . --src src --format json
   ```

   - **Default (`--preset default`)**: hard `error` on objective defects (`<script setup lang="ts">`, `<style scoped>` `@apply`, non-comment `JSON.parse(JSON.stringify)`, sibling `foo.ts`+`foo/`); allows PascalCase `.tsx` components; `warn` on universal anti-entropy smells (`utils/`/`helpers/`/`common/`/`misc/`, `*Card.vue`/`*List.vue`/`*Box.vue`/`*Manager.vue`/`*Details.vue`, non-root barrel `index.ts`, test/TS naming drift). Pass `--strict` to fail on warnings.
   - **Strict modular (`--preset strict-modular`)**: promotes all warnings to `error` and additionally bans `composables/`, `domain/`, `application/`, `services/`, `types/`, `schemas/`, feature `components/`, unauthorized `core/`, and `*-types.ts`.

2. **Cross-language file size & nesting depth budgets** (auto-detects existing source roots):

   ```bash
   node .agents/skills/architecture-guardrails/scripts/audit-file-budget.mjs --root . --format json
   ```

3. **Rust / Python module layout invariants**:

   ```bash
   node .agents/skills/architecture-guardrails/scripts/audit-module-layout.mjs --root . --lang all --format json
   ```

   Checks single-file `mod.rs` leaf dirs, non-test `#[path]`, and Python sibling `.py`+dir by default (allowing standard Python `__init__.py` re-exports). Pass `--preset strict-modular` (or `--forbid-rust-sibling` / `--forbid-python-init-reexport`) to also ban Rust 2018 `foo.rs`+`foo/` style and Python `__init__.py` re-exports.

4. **Post-refactor documentation links, code paths & retired glossary terms**:

   ```bash
   node .agents/skills/architecture-guardrails/scripts/check-docs-integrity.mjs --root . --format json
   ```

## Architectural judgment rules (Agent-owned)

1. **No single-feature leakage into shared layers**: promote helpers to `foundation/` or `shared/` only when 2+ isolated features consume them or they own the sole OS/transport boundary.
2. **Break cycles downward or via inversion**: extract an L0 leaf primitive with zero peer imports, or invert control via startup-wired hooks/traits—never add an upward import.
3. **Cohesive sizing without micro-fragmentation**: split oversized modules by distinct responsibility, not into 10-line forwarding wrappers.
4. **Extend via declarative registries**: replace cross-layer `switch`/`match`/`v-if` hubs with typed descriptor registries.
5. **Unblind generated contracts in dead-code checks**: keep generated wire types under one canonical root checked by `knip`.

## On-demand resources

- `references/layering-and-cycles.md` — frontend macro layers, backend L0–L5 DAG, cycle-breaking, and registry patterns.
- `references/frontend-depcruise-template.md` — `dependency-cruiser`, Oxlint, and Knip templates.
- `references/doc-architecture-pattern.md` — single-authoritative-doc map and canonical glossary workflow.
- `references/css-token-guard.md` — Tailwind v4 `@source` scoping and CSS custom property namespace checks.
- `assets/guardrails.example.json` — full configuration template for all scripts.
