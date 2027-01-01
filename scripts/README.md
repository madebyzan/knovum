# Repository Scripts

Scripts are organized by single responsibility across quality checks, CI maintenance, desktop packaging, release orchestration, publishing diagnostics, and cross-stack contract generation:

- `scripts/checks/` — read-only quality gates shared between local dev and CI:
  - `stage-runner.mjs`: cross-platform process execution, phased fail-fast scheduler, and Node test discovery.
  - `run.mjs`: declarative target registry (`all`, `fast`, `web`, `rust`, `rust-static`, `rust-native`, `rust-native-all`, `rust-inference`, `rust-test`, `python`, `typecheck`, `e2e-build`, `e2e`) with `--changed` support.
  - `line-budget.mjs`: single source of truth for cross-language non-blank line budgets (`.vue`, `.ts`, `.rs`, `.py`).
  - `frontend-audit.mjs` + `frontend/`: single-pass Knovum frontend static audit (`frontend/module-naming.mjs`, `frontend/source-patterns.mjs`, `frontend/design-tokens.mjs`) with `--changed` git filtering.
  - `docs-integrity.mjs`: Markdown relative link, backtick source path, and retired-term checker covering repo docs, `DESIGN.md`, subsystem READMEs, and `.agents/skills/`.
  - `__tests__/`: `node:test` self-tests for design-token verification, docs integrity, frontend audit, and the line-budget consistency guard pinning `.oxlintrc.json`, `src-tauri/src/architecture_tests.rs`, and `python/tests/test_architecture.py` to `scripts/checks/line-budget.mjs`.
- `scripts/ci/` — GitHub Actions orchestration and maintenance scripts:
  - `changed-subsystems.mjs`: PR subsystem classifier driven directly by `docs-integrity.mjs` and `contracts.mjs`.
  - `refresh-dependabot-lock.mjs`: Cargo lockfile refresher deriving exact-pinned crates from `src-tauri/crates/inference-worker/Cargo.toml`.
- `scripts/desktop/` — layered desktop Tauri CLI, builders, and packaging verification:
  - `cli.mjs`, `cli-options.mjs`, `toolchain-env.mjs`: single desktop CLI entrypoint (`dev`/`build`, `--skip-deps`), target/platform option parsing, and shared Cargo/`uv` toolchain environment.
  - `builders/`: `rust-sidecars.mjs` (Cargo JSON artifact extraction) and `python-agent.mjs` (`uv` sync, PyInstaller build, smoke and distribution verification).
  - `packaging/`: `release-policy.mjs`, `resource-manifest.mjs`, `binary-inspection.mjs`, `stage-runtime.mjs`, `tauri-bundler.mjs`, and `windows-installer-verify.mjs`, plus 1:1 unit tests in `__tests__/`.
- `scripts/release/` — release notes and publication assembly (GitHub Releases is the single source of truth):
  - `release-notes.mjs`: structured release notes generator (`generate` strictly from merged PR `## Release notes` sections) and published-release updater sync (`sync-updater` keeps `latest.json` and `SHA256SUMS.txt` aligned with the final GitHub Release body).
  - `release-manifest.mjs`: multi-platform bundle normalizer, Tauri v2 `latest.json` builder, and `SHA256SUMS.txt` generator.
- `scripts/build-browser-extension.mjs` — bundles the Manifest V3 Chrome companion extension (`browser-extension/`) via `pnpm build:browser-extension`.
- `scripts/publish-dev/` — local Publishing Studio adapter diagnostics and dry-run harnesses (`pnpm publish:doctor`, `pnpm publish:try`).
- `scripts/contracts.mjs` — cross-stack Rust-to-TypeScript/Python contract generation (`pnpm contracts:generate`) and drift check (`pnpm check:contracts`).

## npm script naming conventions

- The segment before `:` is the family's shared axis (what tab completion groups on); the suffix varies within the family.
- `check:*` is reserved for read-only validation gates; the umbrella `pnpm check` runs `run.mjs all`.
- Mutating operations use `<domain>:<verb>` (`contracts:generate`, `desktop:dev`, `e2e:build`).
- Bare verbs expose one stage or tool for fast iteration (`lint`, `format`, `typecheck`, `test`).
- Multi-stage pipelines are declared in `run.mjs` targets; package.json never chains raw tools with `&&`.
- Atomic gates are invoked directly so their full CLI stays reachable (`--changed`, `--format json`).
- Alias chains over sibling script names are the one allowed exception (`security` chains `security:web && security:python && security:rust`).

## Windows build & packaging notes

- **260-character MSVC path budget**: Nested CMake supplier builds run under `%LOCALAPPDATA%\knovum-build\<fingerprint>` so paths stay below `MAX_PATH`. `cargo clean` does not remove that directory; delete it manually to reclaim disk space or force a full supplier rebuild.
- **`comctl32` in Windows unit tests**: Keep `/DELAYLOAD:comctl32.dll` paired with `/DEFAULTLIB:delayimp.lib` when embedding v6 common-control manifests.
- **Verification tool versions**: Check minimum version floors (for example 7-Zip `>= X.Y`) instead of exact version equality so GitHub runner image updates do not break releases.
