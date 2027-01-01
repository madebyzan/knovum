# Packaging & Bundled Runtime

Knovum packages platform-specific desktop installers for macOS (`aarch64`, `x64`) and Windows (`x64`) via `pnpm package`. Release orchestration lives under `scripts/desktop/` and `scripts/release/`.

## Bundled media & inference resources

- **FFmpeg (`src-tauri/resources/bundled-runtime/README.md`):** Only target-specific static FFmpeg binaries, license notices, compiled dependency evidence, and `media-manifest.json` are bundled inside the desktop application. Desktop development automatically prepares and verifies the matching host FFmpeg resource before starting Vite.
- **Precompiled inference runtime:** `src-tauri/crates/inference-runtime/build_support/prebuilt.rs` fetches the pinned `knovum-inference-runtime` archive for the active target and validates its SHA-256 digest.
- **Python Agent sidecar:** `pnpm runtime:provision` verifies runtime inputs; `pnpm package` stages the application worker and its trusted descriptors for exactly one target platform. `yt-dlp`, Deno, CPython, and third-party Python packages are provisioned outside the static media bundle tree.

## Release workflow

1. Pushing a `v*` tag triggers the release workflow to build macOS and Windows installers into a draft GitHub Release.
2. `scripts/release/release-notes.mjs` compiles structured release notes directly from merged PR `## Release notes` sections.
3. `scripts/release/release-manifest.mjs` normalizes multi-platform bundles and generates Tauri v2 `latest.json` and `SHA256SUMS.txt`.
4. After publishing, `sync-updater` keeps `latest.json` and `SHA256SUMS.txt` synchronized with the final GitHub Release body.

See [scripts/README.md](../scripts/README.md) for the complete script inventory and packaging verification modules.
