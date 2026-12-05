# Release & Packaging Operations

Code-verifiable invariants live in `scripts/checks/` and `src-tauri/src/architecture_tests.rs`. This file keeps only operational release and packaging rules that cannot be inferred from source code alone.

## 1. Local & CI Build Hygiene

- Use Cargo's default `dev`/`test` profiles (`debug = "line-tables-only"`, `[profile.dev.package."*"] debug = false`) and the checkout's normal `target/` directory.
- Serialize concurrent builds sharing `target/` rather than cloning target directories or adding ad-hoc `RUSTFLAGS`. Use `--profile debugging` only when full debugger symbols are required.
- Production desktop builds compile without the `contract-codegen` Cargo feature (enabled only by `src-tauri/tools/contract-exporter`).
- Frozen builds require the matching target host; cross-host packaging is rejected.

## 2. Windows Packaging Pitfalls

- **260-character MSVC path budget**: keep native C/C++ supplier build directories short so nested CMake paths under Cargo's `OUT_DIR` do not fail compilation.
- **`comctl32` in Windows unit tests**: keep `/DELAYLOAD:comctl32.dll` paired with `/DEFAULTLIB:delayimp.lib` when embedding v6 common-control manifests.
- **Verification tool versions**: check minimum version floors (e.g. 7-Zip `>= X.Y`) instead of exact version equality so GitHub runner image updates do not break releases.

## 3. Release Sequence

1. Ensure the target commit is on `main` and `pnpm check` passes.
2. Add reviewed release notes under `docs/release-notes/` and verify version parity across `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`.
3. Tag the release commit; `release-candidate.yml` runs security advisories and parity checks once on Linux before launching billed macOS/Windows runners.
4. Keep platform upload jobs serialized (`max-parallel: 1`) so Tauri's updater `latest.json` merge cannot race.
5. Verify extracted macOS `.app` and Windows NSIS/MSI inventories against the sealed build manifest before publishing the draft release.
