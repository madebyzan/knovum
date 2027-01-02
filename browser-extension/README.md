# Knovum Chrome Companion Extension

Manifest V3 companion extension (`browser-extension/manifest.json`) that connects Knovum Desktop's web clipping and Publishing Studio workflows to your local Chrome browser over Knovum's loopback HTTP bridge (`127.0.0.1:47821`).

## Fixed Extension Identity & Zero Re-Pairing Updates

- `browser-extension/manifest.json` pins an official RSA public key (`key`), producing the permanent Chrome extension ID `dgeinpaiaelhjmcejhlcdfndkkdhmibk` regardless of install directory or OS.
- Knovum Desktop automatically trusts this official ID in its local gateway CORS allowlist (one-time pairing for a scoped Bearer token is still required).
- Knovum Desktop bundles the compiled extension inside its application resources and syncs it in-place into a fixed per-user folder (`$APPDATA/browser-extension`). When Knovum updates, files in that folder are overwritten in-place — clicking **Reload** in the extension popup upgrades the extension immediately while preserving `chrome.storage.local` pairing credentials.

## Build & Package

```bash
# Build dist/ and sync into src-tauri/resources/browser-extension/
pnpm build:browser-extension

# Also produce a standalone sideload ZIP (with pinned key) or Chrome Web Store ZIP (key stripped)
pnpm build:browser-extension --zip ./Knovum_chrome-extension.zip
pnpm build:browser-extension --cws-zip ./Knovum_chrome-extension_cws.zip
```

In development, open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select `browser-extension/dist` (or open the managed folder from Knovum Desktop → **Settings → Local Access → Open extension folder**).

## Local Adapter Diagnostics & Testing

- Run Vitest unit tests via `pnpm check:web` or `pnpm exec vitest run browser-extension/`.
- Inspect local publishing environment health with `pnpm publish:doctor` (`scripts/publish-dev/`).
- Dry-run a platform adapter with `pnpm publish:try`.

## Security Boundary

- Communicates strictly over loopback (`127.0.0.1`) with the user's running Knovum Desktop instance.
- Never reads or stores Knovum's `secrets.db` credentials; session cookies remain inside the user's own Chrome profile.
