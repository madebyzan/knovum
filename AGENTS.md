# Knovum Agent Contract

Local-first desktop AI knowledge workbench: Vue 3 + TypeScript (`src/`), Tauri 2 + Rust (`src-tauri/`), Python Deep Agent runtime (`python/`).

## 1. Fast Feedback Loop (Trust Gates Over Memory)

Architectural layering, naming, file budgets, dead contracts, Tauri capabilities, SQLite triggers, and Python packaging are enforced mechanically. Verify every edit with the narrowest gate first, then widen before merge:

- **Inner loop (sub-second)**: `node scripts/checks/run.mjs fast --changed` (drop `--changed` for full `src/`)
- **Web**: `pnpm check:web` (Oxlint, Oxfmt, single-pass frontend audit, docs integrity, Node & skill tests, `vue-tsc`, `depcruise`, `knip`, Vitest)
- **Rust**: `pnpm check:rust` (`cargo fmt`, `clippy -D warnings`, `architecture_tests.rs`, SQLite & unit tests)
- **Python**: `pnpm check:python` (Ruff, Mypy, `python/tests/test_architecture.py`)
- **Cross-language wire contracts**: `pnpm contracts:generate` after changing Rust DTOs/events/error codes; verify with `pnpm check:contracts`
- **Full pre-merge**: `pnpm check`

## 2. Authoritative Map (Jump Straight Here)

| Concern                          | Single Owner                                                                                                                                                                                                                                                                                                                |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend macro layers            | `src/app/` → `shell/` → `features/{spaces,voices,settings,extensions,dictation}/` → `foundation/` → `shared/{contracts/generated,ui,rich-content}/`                                                                                                                                                                         |
| WebView OS & typed IPC           | `src/foundation/desktop/`, `src/foundation/ipc/{invoke-command,listen-event}.ts` (never import `@tauri-apps/*` in `.vue` or `presentation/`)                                                                                                                                                                                |
| Rust L0–L5 acyclic DAG           | `L5 app/` → `L4 desktop/,backup/,local_gateway/` → `L3 spaces/,voices/,dictation/` → `L2 ai/,documents/,media/,images/,local_resources/,extensions/,external_agents/,agent_runtime/` → `L1 sqlite.rs,secrets/,preferences/,object_storage/` → `L0 foundation/`                                                              |
| Tauri command registry & ACLs    | `src-tauri/src/foundation/tauri_commands.rs`, `src-tauri/src/spaces/command_registry/declarations.rs`, `src-tauri/capabilities/*.json`                                                                                                                                                                                      |
| Declarative extension registries | `LocalModelManifest` (`src-tauri/src/local_resources/manifest*.rs`), `ProviderDescriptor` (`src-tauri/src/ai/providers/descriptors.rs`), `ContentKindRegistry` (`src/features/spaces/model/content-kind-registry.ts`), `canvas-node-renderer-registry` (`src/features/spaces/canvas/host/canvas-node-renderer-registry.ts`) |
| Shipped SQLite migrations        | `src-tauri/src/spaces/db/migrations/*.sql` (upgrade tests: `src-tauri/src/spaces/db/tests/upgrades.rs`)                                                                                                                                                                                                                     |

## 3. High-Impact Change Recipes

- **Adding a Tauri command**: keep `#[tauri::command]` ≤ 40 lines and `async` if touching windows; register it in `tauri_commands.rs` (or `spaces/command_registry/declarations.rs`), wire the plugin handler, grant the permission in `src-tauri/capabilities/<feature>.json`, and run `pnpm contracts:generate`.
- **Changing Rust DTOs / errors / events**: edit Rust types only, run `pnpm contracts:generate`, never hand-edit `src/shared/contracts/generated/` or `python/schemas/`.
- **Adding models / providers / content kinds**: extend the declarative registries above instead of adding cross-layer `switch`/`match`/`v-if` trees.

## 4. Non-Negotiable Red Lines

1. **Append-only SQLite migrations**: never modify, rename, or delete a shipped `migrations/*.sql`; always append the next numbered migration and never ask users to delete `spaces.db`.
2. **Secrets isolation**: never expose API keys/tokens to renderer state, Pinia, `localStorage`, logs, or backups (`secrets.db` stays `DELETE`-mode, `0600`; renderer access goes solely through `src/foundation/secrets/secret-store.ts`).
3. **Domain-specific naming**: name files, types, and variables by concrete domain meaning—never vague buckets (`result`, `data`, `detail`, `info`, `utils`, `helpers`, `common`, `*Card.vue`, `*Manager.vue`).
4. **OSS-first & single toolchain**: prefer mature OSS libraries over custom subsystems; use Oxlint/Oxfmt (never add ESLint/Prettier) and `sqlx` (never `rusqlite` or `tauri-plugin-sql`).
5. **No single-feature leakage**: promote code to `foundation/` or `shared/` only with 2+ isolated feature consumers or a sole OS/IPC boundary; never treat `spaces/` as a generic dumping ground.
6. **Cargo & test hygiene**: use default Cargo profiles and the normal `target/` (serialize builds; no cloned target dirs or ad-hoc `RUSTFLAGS`); never locate UI elements in unit/E2E tests by rendered translated copy.

## 5. Derivation Principles (Deciding What the Rules Don't Cover)

Red lines and gates say _what_; these say _why_—apply them whenever no rule covers the case:

1. **Single source of truth**: every rule, constant, and contract has exactly one owning implementation; all other sites import it or are generated from it. Before duplicating anything, name its owner—if none exists, create one. (Line budgets: owned by `.agents/skills/architecture-guardrails/scripts/lib/line-budget.mjs`, pinned across Oxlint/Rust/Python by `scripts/checks/__tests__/line-budget-consistency.test.mjs`.)
2. **Mechanism vs policy**: portable skill engines own mechanism; this repo owns policy as config or registry data (§2). Extend an engine through config—never fork it into a second engine. Repo scripts may import from `.agents/skills/`, never the reverse. (`scripts/checks/frontend-audit.mjs` is Knovum policy atop the skill's structure-audit engine.)
3. **Visible failure over silent drift**: every known exception and cross-file invariant is declared in config and pinned by a test, so divergence fails at the gate instead of drifting silently. (Wire-vocabulary i18n keys: exempted by `serializedValueMaps` in `src/foundation/i18n/__tests__/locale-completeness.test.ts`.)
4. **Root cause, never a shim**: when a gate or convention conflicts with runtime reality, reshape the underlying code or declare the exception—never add translation layers, forwarding wrappers, or compat flags to appease it. (i18n keys mirroring generated enum values stay verbatim; renaming them would require a runtime transform.)
