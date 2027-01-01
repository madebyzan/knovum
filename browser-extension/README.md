# Knovum Chrome Companion Extension

Manifest V3 companion extension (`browser-extension/manifest.json`) that connects Knovum's desktop Publishing Studio and web clipping workflows to your local browser over Knovum's loopback HTTP bridge (`127.0.0.1:47821`).

## Build & load unpacked

Build the extension bundle from the repository root:

```bash
pnpm build:browser-extension
```

Then open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select the generated output directory produced by `scripts/build-browser-extension.mjs`.

## Local adapter diagnostics & testing

- Run Vitest unit tests (including publishing composer security & queue tests) via `pnpm check:web` or `pnpm exec vitest run browser-extension/`.
- Inspect local publishing environment health with `pnpm publish:doctor` (`scripts/publish-dev/`).
- Dry-run a platform adapter with `pnpm publish:try`.

## Security boundary

- Communicates strictly over localhost with the user's running Knovum desktop instance.
- Never reads or stores Knovum's `secrets.db` credentials; session cookies remain inside the user's own Chrome profile.
