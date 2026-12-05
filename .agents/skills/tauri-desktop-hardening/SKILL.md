---
name: tauri-desktop-hardening
description: Audit and harden Tauri 2 + Rust desktop applications across window capabilities, CSP boundaries (string or object CSP), OS-crate target gating, thin async IPC commands (WebView2 deadlock prevention), secret storage isolation, contract codegen, and multi-platform packaging. Use when adding Tauri commands/plugins, modifying capabilities or CSP, debugging Windows/macOS desktop builds, or reviewing desktop security. Do not use for pure web apps, Node servers, or Electron apps.
compatibility: Requires Node.js >= 20
---

# Tauri 2 Desktop Hardening

Enforce least-privilege capabilities, deadlock-free IPC handlers, isolated secrets, and deterministic cross-platform desktop packaging.

## When to use

- Adding or reviewing `#[tauri::command]` handlers, in-process Tauri plugins, or `capabilities/*.json` grants.
- Hardening `tauri.conf.json` CSP, window isolation, or `Cargo.toml` platform dependencies.
- Setting up Rust-to-TypeScript/Python single-source contract generation or macOS/Windows release verification.

## When NOT to use

- Pure browser SPAs, backend web APIs, or Electron apps.
- General module layering (use `architecture-guardrails`) or SQLite schema migrations (use `sqlite-migration-guard`).

## Deterministic checks (run first)

Both scripts are read-only and accept `--root`, `--config`, and `--format text|json` (exit `0` pass, `1` errors, `2` bad args/config):

1. **Tauri configuration, CSP, capabilities & OS-crate audit**:

   ```bash
   node .agents/skills/tauri-desktop-hardening/scripts/audit-tauri-security.mjs --root . --tauri-dir src-tauri --format json
   ```

   Checks: disabled/null CSP (`csp-disabled`), string or object CSP `connect-src` external origins, explicit `app.security.capabilities` sync (skipped when omitted per Tauri 2 auto-load behavior), high-risk permissions (`shell:default`, `shell:allow-execute`, `sql:`, `fs:default`, `$HOME`, `remote`), `tauri-plugin-sql` absence, and OS crate target-gating across `[dependencies]`, `[dependencies.<crate>]`, and `[workspace.dependencies]`.

2. **Tauri command hygiene & WebView2 deadlock audit**:

   ```bash
   node .agents/skills/tauri-desktop-hardening/scripts/audit-tauri-commands.mjs --root . --src-dir src-tauri/src --format json
   ```

   Errors (`severity: "error"`): sync `#[tauri::command]` creating a WebView (`WebviewWindowBuilder::new/from_config`) or mutating window state (`.set_focus()`, `.minimize()`, `.maximize()`, `.set_size()`, `.set_position()`, or `.show()`/`.hide()`/`.close()` in window context — causes Windows WebView2 deadlocks) and bloated handlers (`> 40` non-blank lines).
   Warnings (`severity: "warn"`, fail with `--strict`): bare `id:` params and `_and_` compound command names.
   Note: indirect window mutation through helper functions must still be reviewed by the Agent.

## Key desktop architecture rules (Agent-owned)

1. **Keep WebView desktop boundaries behind one foundation layer**: confine `@tauri-apps/*` and typed `invokeCommand`/`listenEvent` wrappers out of UI components.
2. **Never expose raw SQL or plaintext secrets to the WebView**: keep SQLite behind Rust commands and isolate credentials in a dedicated `DELETE`-mode, `0600` database.
3. **Avoid HTML5 Drag-and-Drop under Tauri `dragDropEnabled`**: use pointer-event dragging instead of `draggable="true"` / `@drop`.
4. **Isolate contract codegen from production binaries**: gate `ts-rs`/`schemars` exporters behind a non-default Cargo feature (`contract-codegen`).

## On-demand resources

- `references/capability-and-secrets-model.md` — plugin ACLs, `secrets.db` invariants, and WebView boundaries.
- `references/contract-codegen-pattern.md` — Rust→TS/Python single-source wire generation and drift checks.
- `references/desktop-packaging-release.md` — Windows 260-char path budgets, `/DELAYLOAD`, and serialized release matrices.
- `assets/tauri-guard.example.json` — sample config with optional extra forbidden permissions.
