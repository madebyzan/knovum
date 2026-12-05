# Knovum Agent Contract

Local-first desktop workbench (Vue 3 + TypeScript + Tauri 2 / Rust + Python agent runtime).

## 1. Source of Truth & Verification (Run First, Trust Gates Over Prose)

All structural, layering, naming, contract, i18n, Tauri capability, and DB invariants are enforced mechanically. Do not guess rules—run the gate and fix every failure:

- Fast local loop (lint, format, single-pass frontend audit, docs integrity, Node & skill tests): `node scripts/checks/run.mjs fast` (add `--changed` for dirty `src/` only)
- Full web gate: `pnpm check:web`
- Full Rust gate (`architecture_tests.rs`, clippy, SQLite tests): `pnpm check:rust`
- Python runtime & packaging parity: `pnpm check:python`
- Full pre-merge gate (includes `pnpm contracts:check`): `pnpm check`

## 2. Hard Red Lines (Not Fully Mechanized)

1. **Frozen SQLite migrations**: never edit, rename, or delete a shipped `migrations/*.sql`; always append the next numbered migration and never ask users to delete `spaces.db`.
2. **Secrets isolation**: never expose integration API keys/tokens to renderer state, logs, or backups (`secrets.db` stays `DELETE`-mode, `0600`).
3. **OSS-first & zero competing toolchains**: prefer mature OSS libraries over custom subsystems; use Oxlint/Oxfmt (never add ESLint/Prettier).
4. **Extend via registries**: add models, providers, content kinds, or renderers through existing declarative registries (`LocalModelManifest`, `ProviderDescriptor`, `ContentKindRegistry`, `canvas-node-renderer-registry`), not cross-layer `switch`/`v-if` trees.
5. **Routine Rust builds**: use default Cargo profiles and the normal `target/`; serialize conflicting builds instead of cloning target directories or adding ad-hoc `RUSTFLAGS`.
6. **Locale-independent tests**: never locate UI elements in unit/E2E tests by rendered translated text.

## 3. Portable Engineering Skills (Load On Demand)

- SQLite migrations & FTS5 triggers → `.agents/skills/sqlite-migration-guard/SKILL.md`
- Tauri 2 security, CSP, async commands & packaging → `.agents/skills/tauri-desktop-hardening/SKILL.md`
- Multi-locale JSON catalogs → `.agents/skills/i18n-catalog-governance/SKILL.md`
- Cross-repo structural / doc-link audits → `.agents/skills/architecture-guardrails/SKILL.md`
