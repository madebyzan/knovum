# Engineering standards

This is the review baseline. Detailed rules remain in their authoritative documents; do not copy them into feature-specific guides.

## Before feature implementation

Define the user outcome, owning capability, state and persistence boundaries, desktop permissions,
and whether execution must continue while the WebView is hidden. Compare maintained solutions
under [oss-first.md](oss-first.md) before adding a non-trivial dependency or custom subsystem.
Identify keyboard/focus behavior, progress and cancellation, and the focused verification needed
to prove the feature's contract. The sections below own the implementation and review baseline.

## Architecture

- Respect the dependency graph in `architecture.md`.
- Keep feature ownership explicit and feature-to-feature dependencies forbidden by default.
- Prefer direct mature vendor APIs over rename-only wrappers.
- Split files by real responsibility, not by arbitrary folder ceremony.
- Authored TS/Vue files have Oxlint's 250-effective-line ceiling for TS/Vue `<script>` blocks and a 280-non-blank-line ceiling for complete Vue SFCs (`scripts/check-vue-sfc-size.mjs`). Split all code, including Rust (350 non-blank lines), by real responsibility rather than by adding forwarding wrappers. Generated contracts are checked separately. Review responsibility and complexity before reaching that ceiling.
- DRY applies to duplicated knowledge and product rules, not to every repeated line of code.
- SOLID is used as a design pressure, not a reason to add interfaces before there are multiple responsibilities or implementations.

## Implementation

- Research stable maintained OSS before non-trivial custom implementation.
- Do not add fallback behavior for static internal invariants.
- Validate real external/persistence boundaries.
- Do not install speculative dependencies.
- Do not widen desktop permissions before the business feature needs them.

## Frontend

- Vue 3 `<script setup lang="ts">`.
- Tailwind CSS v4 semantic tokens from `tokens.css`.
- Reka for interactive/accessibility primitives.
- Pinia for cross-view session state; TanStack Vue Query for async/server state.
- No arbitrary pixel typography or icon sizes for ordinary product UI.
- Verify theme, text size, density, locale, reduced motion, keyboard navigation, and focus state.
- Durable/background/Rust/persistence failures go through structured desktop logging (`src/foundation/desktop/logger.ts` inside `.vue` and `presentation/` modules; direct `@tauri-apps/*` imports are forbidden in UI/presentation by Oxlint); user-action failures also surface through product UI when actionable. Browser `console.*` is reserved for deliberate development-only diagnostics.

## Rust

- Prefer official Tauri plugins.
- macOS and Windows behavior are designed separately where platform conventions differ.
- Long-running Rust work streams through Tauri Channels into the Task Center.
- Credentials use the dedicated local SQLite database through Rust secret commands.
- Shipped migrations are immutable. A persisted-schema change is the next numbered migration that carries existing rows forward, with a test that upgrades the previously shipped schema — see [data-ownership.md](data-ownership.md) §Migration policy.
- Capabilities are least privilege and window-scoped.

## Names and boundaries

- Rust uses snake_case modules/functions, PascalCase types and explicit serde names for stable external IDs. Web uses kebab-case TS files, PascalCase Vue components and `use` only for reactive lifecycle APIs.
- Keep module and test ownership obvious. Prefer conventional Rust module paths and use `mod.rs` for directory modules. Keep reusable TypeScript fixtures under the owning `__tests__/support/`; executable TypeScript suites use `.test.ts`.
- Path, symbol, IPC and suffix rules are defined only in [naming-conventions.md](naming-conventions.md). Name by the actual operation or owned concept; do not add a service/manager/adapter suffix to a forwarding function.
- Application IPC errors follow the envelope and normalization boundary in `architecture.md`. Cancellation decisions use stable codes, not message substrings. Log at the owner that can add context; cleanup failures do not overwrite the original failure or a successful commit.
- Keep committed Space facts in the single session projection. Derive display values directly; retain drafts only with their Space/node identity and an explicit reset lifetime, as defined in `spaces.md`.
- A suppression requires a concrete limitation. Schema-only types and platform-only fields may explain unused fields; working application commands must not use blanket unused-import or dead-code suppressions.

- Rust owns IPC wire DTOs through ts-rs; all generated TypeScript contracts live under the single root `src/shared/contracts/generated/` (organized by domain subdirectories `core/`, `ai/`, `dictation/`, `extensions/`, `settings/`, `spaces/`). Runtime validation remains at external boundaries and is anchored to generated types. UI projections may differ deliberately, but must not copy a wire interface. Runtime enum values, typed Tauri event names (`knovum://<domain>/<event>`), and Python runtime constants are generated from the same Rust source. Generated output is excluded from authored-code lint/format rules; it must remain deterministic and pass TypeScript checks.

## Architecture anti-drift rules and guardrail matrix

Every structural invariant learned from whole-repository hardening is mechanically enforced so architecture cannot silently regress:

1. **No single-feature leakage into `foundation/` or `shared/ui/`.** Promote only genuine cross-feature infrastructure (2+ isolated features) or sole OS/WebView boundaries (`src/foundation/desktop/`, `src/foundation/ipc/`). Keep static locales in `src/locales/` and Markdown/Mermaid rendering in `src/shared/rich-content/`.
2. **No gravity well in `spaces/`.** Global capabilities and reusable engines stay outside `spaces/` (`voices/`, `documents/markdown_media/`, `documents/extraction/coverage.rs`, `media/`, `foundation/loopback_mcp.rs`). Inside `src/features/spaces/`, obey the strict 5-layer DAG (`L0 model` ← `L1 engines` ← `L2 session & canvas host` ← `L3 vertical slices` ← `L4 canvas/workbench & workspace`) with zero submodule cycles.
3. **Single-source-of-truth contracts and typed IPC.** All Rust→TS wire DTOs live solely under `src/shared/contracts/generated/<domain>/` with `knip` dead-contract detection enabled (never re-add `ignoreIssues` for generated files). Use typed `AppErrorCode`, generated `TauriCommandName`, and `TauriEventMap` (`listen-event.ts`); never use `invokeCommand<unknown>`, ad-hoc string error codes, or raw event strings. Anchor IPC Zod schemas with `satisfies z.ZodType<...>`. Exclude `contract_codegen` from production binaries via the `contract-codegen` Cargo feature.
4. **Thin IPC adapters and capability parity.** Keep every `#[tauri::command]` ≤ 40 lines delegating to testable domain functions, declared once in `src-tauri/src/foundation/tauri_commands.rs` or `src-tauri/src/spaces/command_registry/declarations.rs` and covered by `src-tauri/capabilities/*.json`.
5. **Cohesive sizing without micro-fragmentation.** Stay under the ceilings (TS/Vue `<script>` ≤ 250 effective lines, complete Vue SFC ≤ 280 non-blank lines, non-test Rust/Python ≤ 350 non-blank lines, non-test Rust nesting depth ≤ 5) without creating 1–15 line micro-files or single-file `mod.rs` wrapper directories.
6. **Extend via registries, not cross-layer branching.** Register new models in `LocalModelManifest`, providers in `ProviderDescriptor`, and Space content/reading/canvas renderers via `ContentKindRegistry`, `READING_SURFACE_COMPONENTS`, and `canvas-node-renderer-registry`.

| Invariant                                                                                                                                                                                                                                                       | Mechanical Gate                                                                                                                                                            | Executed In              |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| Frontend macro layers, feature isolation & `spaces/` 5-layer DAG                                                                                                                                                                                                | `.dependency-cruiser.cjs` (`no-feature-deep-penetration`, `spaces-internal-layering`, `canvas-core-is-headless`, `presentation-uses-no-ipc-or-persistence`, `no-circular`) | `pnpm check:web` & CI    |
| Zero `@tauri-apps/*` in `.vue` / `presentation/`, TS/script ≤ 250L, complexity ≤ 10                                                                                                                                                                             | `.oxlintrc.json`                                                                                                                                                           | `pnpm check:web` & CI    |
| Complete Vue SFC ≤ 280 non-blank lines                                                                                                                                                                                                                          | `scripts/check-vue-sfc-size.mjs` (`pnpm check:sfc`)                                                                                                                        | `pnpm check:web` & CI    |
| Zero dead authored code & zero dead generated contracts                                                                                                                                                                                                         | `knip.json` (unblinded generated contracts)                                                                                                                                | `pnpm check:web` & CI    |
| Rust acyclic top-level DAG, L0–L5 tiers, thin commands ≤ 40L, depth ≤ 5, file size ≤ 350L, capability grants, zero scheduler workflow literals, zero proxy inline SQL, zero sibling `foo.rs`+`foo/`, zero single-file `mod.rs` leaves & zero non-test `#[path]` | `src-tauri/src/architecture_tests.rs`                                                                                                                                      | `pnpm check:rust` & CI   |
| Python DAG acyclicity, `transport`/`contracts` framework isolation & `agent.spec` ↔ `pyproject.toml` parity                                                                                                                                                     | `python/tests/test_architecture.py`                                                                                                                                        | `pnpm check:python` & CI |
| Cross-language contract freshness (Rust → TS & Python)                                                                                                                                                                                                          | `scripts/contracts.mjs --check` (`pnpm contracts:check`)                                                                                                                   | `pnpm check` & CI        |
| Documentation links, referenced paths & banned stale tokens                                                                                                                                                                                                     | `scripts/check-docs-links.mjs` (`pnpm check:docs`)                                                                                                                         | `pnpm check:web` & CI    |
| Shipped SQLite migration immutability                                                                                                                                                                                                                           | `.github/workflows/quality.yml` (`migrations` job) & `spaces/db/tests/`                                                                                                    | CI & `pnpm check:rust`   |

## Testing and gates

```bash
pnpm check:web
pnpm check:rust
pnpm check:python
pnpm check
```

Production Renderer and Node-backed test compilation use separate `tsconfig.json` and `tsconfig.tests.json` projects; both run in `pnpm typecheck`. Tests are not hidden from checking to avoid Node type errors.

Dependency-cruiser proves the encoded Renderer dependency rules (including `no-feature-deep-penetration`, `spaces-model-is-pure-leaf`, `canvas-core-is-headless`, and `presentation-uses-no-ipc-or-persistence`). Rust structural invariants are enforced mechanically by `src-tauri/src/architecture_tests.rs` (acyclic top-level DAG, L0–L5 tier boundaries, thin `#[tauri::command]` adapters, zero hardcoded workflow literals in the run scheduler, and zero inline SQL in `agent_mcp_server/extensions/proxy.rs`). Python module layering, acyclicity, framework isolation, and PyInstaller spec parity are enforced by `python/tests/test_architecture.py`. Documentation links and paths are checked by `scripts/check-docs-links.mjs`.

The repository uses Oxlint/Oxfmt, dependency-cruiser, Knip, jscpd, Vitest, Vue Test Utils, rustfmt, Clippy and Rust tests. Desktop-affecting changes also require real macOS/Windows builds.

## Documentation required with code changes

Update documentation in the same PR for changes to architecture, design tokens, permissions, persistence schema, commands, background task contracts, packaging, or release behavior.

The Quality workflow covers Rust gates and desktop compilation on macOS arm64/x64 and Windows x64; advisory audits run in the Security workflow and check the single Agent/tooling project lock directly with uv. The web gate includes the few desktop helper tests; actual model measurements and target-platform release acceptance remain separate. Contract drift checks use the generator-owned output list. Directory and naming conventions remain review requirements rather than a custom scanning subsystem.

## Continuous integration cost

A gate is only useful if its answer arrives while the change is still being worked on, so the
pipeline is designed around where the time actually goes. The web, Python, license and workflow
gates answer in minutes on one Linux runner. The Rust matrix compiles 1300 crates including C/C++
suppliers, which is 35-45 minutes per cold compile per platform and dominates everything else.

- One Cargo dependency cache per platform, published only by `main` and keyed by `Cargo.lock`, is
  restored by every pull request and by `Platform check`. A failed job still publishes it, because
  the run after a platform failure is the one that most needs warm dependencies.
- `.github/actions/setup-rust-build` is the only definition of a Rust build environment. A job that
  compiles the application uses it instead of repeating toolchain, dependency or cache steps.
- `pnpm check:rust` runs formatting and duplicate checks first, then Clippy (`-D warnings`) followed by the Rust workspace test suite (including `architecture_tests`).
- The release workflow decides tag, notes and advisories once on Linux and does not repeat the gates
  that admitted the commit to `main`. Its platform matrix stays serialized because the Tauri action
  merges one shared `latest.json`.
- `Platform check` reproduces a single platform on demand. A platform-specific failure is iterated
  there, not by pushing commits through the full matrix.

Workflow definitions are linted by actionlint in the Quality workflow: a malformed expression, an
unknown input or a defect in an embedded `run:` script is otherwise reported by a failed run that
costs hours of desktop runners. The gate uses the actionlint image because it carries shellcheck;
the bare binary silently skips every shell script.
