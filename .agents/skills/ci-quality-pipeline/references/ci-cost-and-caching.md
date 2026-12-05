# CI Cost Control, Caching, and Workflow Topology

Load this reference when structuring GitHub Actions for multi-language or native-compiled repositories.

## 1. Separate deterministic PR gates from external-state audits

A pull-request gate must depend solely on the code in the pull request:

- **PR gate (`quality.yml`)**: formatting, linting, typechecking, unit/architecture tests, lockfile presence, workflow linting (`actionlint`), and dependency **licenses** (a static property of the locked graph).
- **Scheduled audit (`security.yml`)**: weekly `cron` + `workflow_dispatch` running npm/Python/Cargo **advisory** checks. Upstream CVE databases change independently of PRs; keeping them out of PR gates stops unrelated disclosures from blocking feature merges.
- **Release gate (`release-candidate.yml`)**: runs advisories once on Linux in a `prepare` job before spawning expensive desktop build runners. Require the tagged commit to be an ancestor of `main` so quality gates are not needlessly repeated across the release matrix.

## 2. Single composite action for native build environments

When Rust/C++ builds compile 1,000+ crates or native suppliers, define the entire environment once in `.github/actions/setup-rust-build/action.yml`:

- Pin Node, package manager, Rust toolchain, `protoc`, and `LIBCLANG_PATH`.
- Configure `Swatinem/rust-cache` with:
  - `shared-key: ${{ runner.os }}-${{ runner.arch }}`
  - `cache-on-failure: "true"` — the retry after a platform link failure needs warm dependencies most.
  - `save-if: ${{ inputs.cache-save }}` — set `true` only on `main` pushes so PR branches do not evict each other's caches.

## 3. On-demand single-platform troubleshooting (`platform-check.yml`)

Provide a `workflow_dispatch` workflow accepting `os` (`macos-latest`, `macos-15-intel`, `windows-latest`) and `command` (`check`, `test`, `clippy`). Engineers iterate on a Windows-only linker issue against the warm cache in minutes instead of pushing commits through the entire matrix.

## 4. Phased local check scheduling

Order local checks to minimize feedback latency and CPU contention:

1. **Phase 1 (seconds, parallel)**: lint, format check, doc links, structural guards, script tests, duplication check.
2. **Phase 2 (medium, parallel)**: multi-tsconfig typechecks, dependency graph (`depcruise`), dead code (`knip`).
3. **Phase 3 (CPU-sensitive, uncontended)**: unit test suite (`vitest` / `pytest`) after compilers finish.
