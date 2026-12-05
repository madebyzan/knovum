# Desktop Packaging, Native Linking, and Release Checklist

Load this reference when debugging macOS/Windows Tauri builds, C/C++ supplier compilation, or release workflows.

## 1. Windows build pitfalls

- **260-character MSVC path limit**: nested CMake/C++ suppliers under Cargo's hashed `OUT_DIR` can silently fail with misleading compiler errors (`No CMAKE_C_COMPILER could be found`). Build suppliers inside a short deterministic path budget and fail explicitly if the budget is exceeded.
- **Duplicate VERSION resource (`CVT1100`) & `comctl32` in unit tests**: when embedding manifests for v6 common controls while running Rust tests on Windows, pass `/DELAYLOAD:comctl32.dll` paired with `/DEFAULTLIB:delayimp.lib` so unit test binaries link cleanly while shipped binaries keep their manifest.
- **Package verification tools**: check a minimum version floor (e.g. 7-Zip `>= X.Y`) instead of exact equality so GitHub Runner image updates do not break releases after an hour of compiling.

## 2. Multi-platform release orchestration

- Run tag/version parity, reviewed release-notes existence, and `pnpm security` **once on Linux** in a `prepare` job before launching billed macOS/Windows runners.
- Require the release tag commit to be an ancestor of `main` so quality gates already verified on `main` are not needlessly duplicated.
- **Serialize platform upload jobs** (`max-parallel: 1`) when Tauri's release action merges a shared `latest.json` updater manifest to prevent simultaneous write races.
- Never allow arbitrary config injection into production signing/updater build commands; lock to the repository-owned release config.
- Verify extracted macOS `.app` and Windows NSIS/MSI inventories against the sealed build manifest before publishing a draft release.
