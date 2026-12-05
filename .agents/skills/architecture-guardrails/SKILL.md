---
name: architecture-guardrails
description: Enforce module layering, feature isolation, naming hygiene, file-size budgets, and acyclic module layout across TypeScript, Vue, Rust, and Python repositories. Use when auditing architecture drift, refactoring monoliths, turning prose guidelines into automated gates, or configuring dependency-cruiser, Oxlint, and Knip boundaries. Do not use for greenfield throwaway prototypes or product feature brainstorming.
---

# Architecture Guardrails

Convert prose architecture rules into deterministic checks while keeping module decomposition cohesive and free of micro-fragmentation.

## When to use

- Auditing a repository for structural drift, catch-all directories (`utils/`, `helpers/`, `services/`), barrel re-exports, or oversized files.
- Designing or hardening frontend feature isolation and backend layered DAGs.
- Breaking circular dependencies or replacing cross-layer `switch`/`v-if` trees with declarative registries.

## When NOT to use

- Single-file scripts, disposable prototypes, or pure business-logic ideation.
- Tauri-specific security permissions or SQLite migration immutability (use `tauri-desktop-hardening` or `sqlite-migration-guard`).

## Deterministic checks (run first)

All scripts are read-only and accept `--root`, `--config`, and `--format text|json` (exit `0` pass, `1` violations, `2` bad args/config):

1. **Frontend structure & naming hygiene**:

   ```bash
   node .agents/skills/architecture-guardrails/scripts/audit-frontend-structure.mjs --root . --src src --format json
   ```

2. **Cross-language file size & nesting depth budgets**:

   ```bash
   node .agents/skills/architecture-guardrails/scripts/audit-file-budget.mjs --root . --format json
   ```

3. **Rust / Python module layout invariants** (sibling file+dir, single-file `mod.rs`, non-test `#[path]`, `__init__.py` re-exports):

   ```bash
   node .agents/skills/architecture-guardrails/scripts/audit-module-layout.mjs --root . --lang all --format json
   ```

## Architectural judgment rules (Agent-owned)

Scripts detect violations; apply engineering judgment when resolving them:

1. **No single-feature leakage into shared layers**: promote code to `foundation/` or `shared/` only when 2+ isolated features consume it or when it owns the sole OS/transport boundary. Demote single-feature helpers back into their owning feature.
2. **Break cycles downward or via inversion**: never fix a cycle by adding an upward import. Extract an L0 pure primitive with zero peer imports, or invert control via startup-wired hooks/traits.
3. **Cohesive sizing without micro-fragmentation**: split oversized modules by distinct responsibility, not by creating 10-line forwarding wrappers or single-file `mod.rs` directories.
4. **Extend via registries**: when adding new providers, model specs, content kinds, or renderers requires editing 3+ `switch`/`match` blocks across layers, replace them with a declarative descriptor registry.
5. **Unblind generated contracts in dead-code checks**: keep generated wire types under one canonical root and include them in dead-code detection (`knip`) so unused DTOs surface immediately.

## Collaboration with other skills

- Run `docs-integrity-guard` after moving or renaming modules.
- Wire these scripts into the fast static phase of `ci-quality-pipeline`.

## On-demand resources

- Read `references/layering-and-cycles.md` for L0–L5 DAG layering, cycle-breaking patterns, and registry design.
- Read `references/frontend-depcruise-template.md` for reusable `dependency-cruiser`, Oxlint, and Knip rule templates.
- Read `references/css-token-guard.md` when auditing Tailwind v4 `@source` scopes and CSS custom property namespaces.
- Copy `assets/guardrails.example.json` to customize rule toggles and project-specific pattern guards.
