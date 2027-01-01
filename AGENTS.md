# Knovum Agent Contract

Local-first desktop AI knowledge workspace built with Vue 3 + TypeScript (`src/`), Tauri 2 + Rust (`src-tauri/`), a bundled Python agent runtime (`python/`), and a Manifest V3 Chrome companion extension (`browser-extension/`).

## Verification

Run the narrowest check while iterating; widen before merge:

- Fast inner loop: `node scripts/checks/run.mjs fast --changed`
- Targeted tests: `pnpm exec vitest run <file>` · `cargo test --manifest-path src-tauri/Cargo.toml --lib -- <filter>` · `uv run --project python --locked pytest <file>`
- Per-stack gates: `pnpm check:web` · `pnpm check:design` · `pnpm check:docs` · `pnpm check:rust` · `pnpm check:python`
- Companion extension build: `pnpm build:browser-extension`
- Wire contracts: `pnpm contracts:generate` after changing Rust contracts; verify with `pnpm check:contracts`
- Full pre-merge: `pnpm check`

## Authoritative Guardrails (Read Only When Relevant)

Let the automated checks stay the single source of truth for exact rules, line caps, and registries:

- UI & design tokens: `DESIGN.md`
- Frontend boundaries & naming: `.dependency-cruiser.cjs`, `scripts/checks/frontend/module-naming.mjs`
- Rust layering, crate isolation & naming: `src-tauri/src/architecture_tests.rs`
- Python boundaries: `python/tests/test_architecture.py`
- Docs link & path integrity: `scripts/checks/docs-integrity.mjs`

## Engineering Principles

- **Strict acyclic boundaries**: keep dependencies strictly directional with zero cycles across crates, modules, and layers. Keep the desktop shell thin and isolate pure domain logic and heavy external dependencies in framework-free modules.
- **Flat, domain-driven organization**: organize directories, files, and APIs by domain responsibility rather than generic technical buckets or nested self-named folders; separate platform-specific code cleanly by OS.
- **Direct ownership, zero shims**: every rule, token, and contract has one canonical owner. Import owners directly instead of adding pass-through forwarding files or re-export hops, and fix root causes rather than working around gates.
- **Clear, resilient APIs**: prefer self-describing domain types over ambiguous boolean flags, keep queries side-effect-free, and avoid poisoning lazy initialization on transient failures.
- **Reuse before building**: prefer mature libraries already in the repository over custom subsystems or competing toolchains.

## Hard Boundaries

- **Never** modify, rename, or delete shipped SQLite migrations (migrations are append-only).
- **Never** expose secrets (`secrets.db` / `local_gateway.db`) to renderer state, browser storage, logs, backups, the Python agent sidecar, or MCP clients.
- **Never** hand-edit generated cross-language contracts.
- **Always** run Cargo commands serially against the shared workspace target directory.
- **Ask first** before adding external dependencies, pushing commits, rewriting git history, or making breaking wire/storage changes.
