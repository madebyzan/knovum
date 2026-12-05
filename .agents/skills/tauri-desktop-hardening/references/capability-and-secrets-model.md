# Tauri 2 Capability, WebView, and Secrets Model

Load this reference when designing Tauri plugin permissions, WebView boundaries, or local credential persistence.

## 1. Plugin-owned ACLs (no root invoke_handler sprawl)

- Register custom commands through scoped in-process Tauri plugins (`tauri::plugin::Builder::new("<key>")`) declared once in a command registry consumed by `build.rs` (`tauri_build::InlinedPlugin::commands(...)`).
- Avoid hand-written `permissions/*.toml` files; grant generated permissions explicitly per window in `src-tauri/capabilities/<feature>.json`.
- Keep `src-tauri/capabilities/*.json` filenames and `tauri.conf.json` `app.security.capabilities` synchronized with an automated check (`audit-tauri-security.mjs`).

## 2. WebView boundary invariants

- Ban `@tauri-apps/*` inside UI components and `presentation/` layers via linter (`no-restricted-imports`); wrap OS and IPC APIs in a single `src/foundation/desktop/` + `src/foundation/ipc/` layer.
- Never grant `tauri-plugin-sql`, `shell:*`, `fs:default`, `$HOME`, or unapproved `remote` capabilities to the main WebView.
- Untrusted embedded webviews (e.g. external documentation or source web readers) must never appear in any capability file's `windows`/`webviews` list.
- Avoid HTML5 Drag-and-Drop (`draggable="true"`, `@drop`, `@dragover`) when Tauri's `dragDropEnabled` is active—use pointer-event dragging instead.
- Prefer native desktop context menus (`Menu.popup()`) over HTML popover context menus for OS-native feel and boundary handling.

## 3. Isolated credential storage (`secrets.db`)

- Never place API keys, OAuth tokens, or passwords in Pinia, `localStorage`, Tauri Store, logs, error messages, or backup archives.
- Store credentials in a dedicated SQLite file (`secrets.db`) using **`DELETE` journal mode** (never WAL, so plaintext never lingers in default-umask `-wal` sidecars) with `0600` Unix file permissions.
- Expose only one renderer entry point (`secret-store.ts`) where integration secrets are write-only from the WebView (`inspect`/`set`/`delete`), never echoed back into renderer state unless explicitly allowlisted for user-editable credential items.
- Document honestly that OS-account file protection is not application-level encryption.
