# Knovum Agent Contract

Local-first desktop AI knowledge workbench: Vue 3 + TypeScript (`src/`), Tauri 2 + Rust (`src-tauri/`), Python Deep Agent runtime (`python/`).

## Commands

Verify with the narrowest gate first, then widen before merge:

- **Inner loop**: `node scripts/checks/run.mjs fast --changed` (lint, format, frontend & design-token audit, `designmd lint`, docs integrity, Node check tests)
- **Web**: `pnpm check:web` (`fast`, duplicates, `vue-tsc`, `depcruise`, `knip`, Vitest)
- **Design system**: `pnpm check:design` (`designmd lint --format text DESIGN.md`)
- **Rust**: `pnpm check:rust` (`cargo fmt`, duplicates, `clippy -D warnings`, `architecture_tests.rs` & unit tests)
- **Python**: `pnpm check:python` (Ruff, Mypy, pytest)
- **Contracts**: `pnpm contracts:generate` after editing Rust DTOs/events/errors; verify with `pnpm check:contracts`
- **Full pre-merge**: `pnpm check`

## On-Demand Context (Read Only When Relevant)

- **UI, tokens, dialogs, layouts, 11-locale i18n**: read `DESIGN.md` and `.agents/skills/knovum-desktop-ui/SKILL.md`.
- **New Rust modules, Tauri commands/events, DTO codegen, Settings panes**: read `.agents/skills/knovum-fullstack-slice/SKILL.md`.
- **Architecture & layering truth**: `.dependency-cruiser.cjs` (frontend), `src-tauri/src/architecture_tests.rs` (Rust L0–L5 DAG & command budgets), `scripts/checks/line-budget.mjs` (line caps), `python/tests/test_architecture.py` (Python).
- **Extension registries** (extend these instead of cross-layer `switch`/`match`/`v-if` trees): `src-tauri/src/local_resources/manifest.rs`, `src-tauri/src/ai/providers/descriptors.rs`, `src/features/spaces/model/content-kind-registry.ts`, `src/features/spaces/canvas/host/canvas-node-renderer-registry.ts`.

## Boundaries

### Always

- **Single source of truth**: every rule, limit, token, and wire contract has one owner; import or generate everywhere else.
- **Root cause over shims**: fix the underlying mismatch or declare an explicit tested exception—never add forwarding wrappers or compat flags to appease a gate.
- **OSS-first**: reuse mature dependencies already in the repo before building custom subsystems.
- **Serialize Cargo builds**: run one Cargo command at a time on default profiles and `src-tauri/target/`.

### Never

- **Never edit, rename, or delete shipped SQLite migrations** (`src-tauri/src/spaces/db/migrations/*.sql` is append-only; never ask users to delete `spaces.db`). Unreleased brand-new feature DBs keep a single `0001_*.sql` until shipped.
- **Never expose secrets** to renderer state, Pinia, `localStorage`, logs, or backups (`secrets.db` stays `DELETE`-mode `0600`; renderer access goes solely through `src/foundation/secrets/secret-store.ts`).
- **Never hand-edit generated wire contracts** (`src/shared/contracts/generated/`, `python/schemas/`).
- **Never import `@tauri-apps/*` in `.vue` or `presentation/`**; route OS/IPC through `src/foundation/ipc/invoke-command.ts` and `src/foundation/ipc/listen-event.ts`.
- **Never add competing toolchains or forbidden shortcuts**: Oxlint/Oxfmt only (no ESLint/Prettier), `sqlx` only (no `rusqlite` or `tauri-plugin-sql`), pointer drag only (no HTML5 `draggable="true"` / `@drop`), and never locate UI elements in tests by translated text.
- **Never use vague bucket names** (`utils`, `helpers`, `common`, `result`, `data`, `detail`, `*Card.vue`, `*Manager.vue`) or leak single-feature code into `foundation/`/`shared/` (requires 2+ isolated consumers or a sole OS/IPC boundary).

### Ask First

- Adding new external dependencies (`package.json`, `src-tauri/Cargo.toml`, `python/pyproject.toml`).
- Pushing commits, rewriting git history, or making breaking wire/storage changes.
