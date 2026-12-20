---
name: knovum-fullstack-slice
description: Wire end-to-end Knovum features across Rust L0-L5 modules, Tauri commands/capabilities, cross-language contract codegen, SQLite DBs, and Settings panes. Use when adding commands, IPC events, Rust DTOs, or new Settings tabs.
---

# Knovum Full-Stack Vertical Slice

Follow this exact touchpoint sequence to avoid multi-minute Cargo rebuild loops and contract drift.

## 1. Rust Module & Command Wiring

1. **Choose the right tier** in the L0–L5 acyclic DAG (`src-tauri/src/architecture_tests.rs`) and register the module in `src-tauri/src/lib.rs`, state/plugin setup in `src-tauri/src/app/mod.rs`, and the tier allowlist.
2. **Command handler**: keep `#[tauri::command]` ≤ 40 non-blank lines, `async` if touching windows, and never use bare `id:` params or `_and_` compound names.
3. **Register & grant ACLs**:
   - Declare command names in `src-tauri/src/app/tauri_commands.rs` (or `src-tauri/src/spaces/command_registry/declarations.rs` for Spaces).
   - Declare emitted events in `src-tauri/crates/foundation-core/src/tauri_events.rs`.
   - Grant permissions in `src-tauri/capabilities/` and register new capability filenames in `src-tauri/tauri.conf.json`.

## 2. Single-Source Cross-Language Contracts

- Edit Rust types only (derive `ts_rs::TS` + `schemars::JsonSchema`), export shared limits/paths/enums in `src-tauri/src/contract_codegen/mod.rs` and `src-tauri/src/contract_codegen/bindings.rs`, then run:
  ```bash
  pnpm contracts:generate
  ```
- Export numeric bounds, default ports, and URL prefixes through generated `contract-values.ts` so TypeScript and Rust never duplicate magic constants. Never hand-edit `src/shared/contracts/generated/`.

## 3. SQLite Database Lifecycle

- **Shipped databases** (e.g., `src-tauri/src/spaces/db/migrations/`): strictly append-only; never edit, rename, or delete a shipped `.sql` file, and add upgrade coverage in `src-tauri/src/spaces/tests/db_upgrades.rs`.
- **Unreleased brand-new feature DBs** (not yet shipped to users): keep a single clean `0001_<feature>.sql` schema while iterating locally; delete only the local dev DB file if its schema changes pre-release.

## 4. Settings Pane Registration

Place each Settings pane in the semantically owning sidebar group (`general`, `ai`, `integrations`, `data`, `information`) across:

1. `src/features/settings/navigation/settings-pane.ts`
2. `src/features/settings/navigation/settings-registry.ts`
3. `src/features/settings/SettingsView.vue`

## 5. Verification Order

- Run Cargo commands **serially** (never overlap builds on `src-tauri/target/`).
- Narrowest first: `node scripts/checks/run.mjs fast --changed` → targeted Vitest / `cargo test --manifest-path src-tauri/Cargo.toml --lib -- <module> architecture_tests` → `pnpm check:contracts` → `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings`.
