---
name: tauri-desktop-hardening
description: Audit and harden Tauri 2 + Rust desktop applications across window capabilities, CSP boundaries, OS-crate target gating, thin async IPC commands (WebView2 deadlock prevention), secret storage isolation, contract codegen, and multi-platform packaging. Use when adding Tauri commands/plugins, modifying capabilities or CSP, debugging Windows/macOS desktop builds, or reviewing desktop security. Do not use for pure web apps, Node servers, or Electron apps.
---

# Tauri 2 Desktop Hardening

Enforce least-privilege capabilities, deadlock-free IPC handlers, isolated secrets, and deterministic cross-platform desktop packaging.

## When to use

- Adding or reviewing `#[tauri::command]` handlers, in-process Tauri plugins, or `capabilities/*.json` grants.
- Hardening `tauri.conf.json` CSP, window isolation, or `Cargo.toml` platform dependencies.
- Setting up Rust-to-TypeScript/Python single-source contract generation or macOS/Windows release verification.

## When NOT to use

- Pure browser SPAs, backend web APIs, or Electron apps.
- General Rust module DAG layering (use `architecture-guardrails`) or SQLite schema migrations (use `sqlite-migration-guard`).

## Deterministic checks (run first)

Both scripts are read-only and accept `--root`, `--config`, and `--format text|json` (exit `0` pass, `1` findings, `2` bad args/config):

1. **Tauri configuration, CSP, capabilities & OS-crate audit**:

   ```bash
   node .agents/skills/tauri-desktop-hardening/scripts/audit-tauri-security.mjs --root . --tauri-dir src-tauri --format json
   ```

   Verifies: capability files stay synchronized with `app.security.capabilities`, `connect-src` does not expose unapproved external origins, high-risk permissions (`shell:`, `sql:`, `fs:default`, `$HOME`, `remote`) are absent, `tauri-plugin-sql` is absent, and OS crates (`objc2*`, `windows*`, `core-graphics`) are target-gated.

2. **Tauri command hygiene & WebView2 deadlock audit**:

   ```bash
   node .agents/skills/tauri-desktop-hardening/scripts/audit-tauri-commands.mjs --root . --src-dir src-tauri/src --format json
   ```

   Verifies: every `#[tauri::command]` stays thin (`<= 40` lines), avoids bare `id:` parameters and `_and_` compound names, and marks window-mutating commands (`.show()`, `.hide()`, `.set_focus()`) `async` so Windows WebView2 cannot deadlock.

## Key desktop architecture rules (Agent-owned)

1. **Keep WebView desktop boundaries behind one foundation layer**: forbid direct `@tauri-apps/*` imports inside UI components/`presentation/` modules; route commands and events through typed `invokeCommand` and `listenEvent` wrappers.
2. **Never expose raw SQL or plaintext secrets to the WebView**: keep SQLite behind Rust commands and isolate credentials in a dedicated `DELETE`-mode, `0600` database with write-only WebView access for integration keys.
3. **Avoid HTML5 Drag-and-Drop under Tauri `dragDropEnabled`**: use pointer-based drag interactions instead of `draggable="true"` / `@drop` to avoid native file-drop interception conflicts.
4. **Isolate contract codegen from production binaries**: gate `ts-rs`/`schemars` exporters behind a Cargo feature (`contract-codegen`) enabled only by the developer exporter binary.

## On-demand resources

- Read `references/capability-and-secrets-model.md` for plugin ACLs, `secrets.db` invariants, and WebView boundaries.
- Read `references/contract-codegen-pattern.md` for single-source Rust→TS/Python wire generation and drift checks.
- Read `references/desktop-packaging-release.md` for Windows path budgets, `/DELAYLOAD`, and serialized release matrices.
- Copy `assets/tauri-guard.example.json` to customize allowed CSP origins, protected webviews, and forbidden permission patterns.
