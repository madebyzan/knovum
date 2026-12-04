# Security

Knovum is a desktop application with access to local repositories, team data, credentials, files, and OS capabilities. Security boundaries are part of the product architecture.

## Rules

- Grant the minimum Tauri capability and scope required by the current feature.
- Keep Shell, arbitrary filesystem, HTTP/WebSocket, updater, and custom command permissions closed until an explicit feature needs them.
- Store tokens and credentials only in the OS credential store. Never log them or persist them in Tauri Store, localStorage, SQLite, Pinia, or query caches.
- Validate all external input: deep links, files, network payloads, IPC payloads, persisted schema data, and user-entered paths/URLs.
- Keep CSP changes narrow and review every new origin.
- Do not bypass certificate/signature verification for production updates.
- Do not commit signing certificates, updater private keys, API secrets, private registry credentials, or local `.env` values.

## MCP client listener

Settings can turn on a loopback endpoint that lets MCP clients such as Claude Code use one Space.

- It is off by default and binds `127.0.0.1` only. Requests with an `Origin` header or a `Host`
  other than `127.0.0.1:<port>` are refused, which closes browser CSRF and DNS rebinding.
- Any local process can register a client, but nothing is granted without consent in the Knovum
  window. The browser page never carries an approve control, so web content cannot frame or click it.
- Authorization codes need PKCE S256, are single use, expire after a minute and are sent only to the
  client's registered loopback redirect URI. Every authorization response carries `iss`.
- Tokens are bearer tokens bound to the resource URI including the port. Knovum stores only their
  digests, access tokens expire after an hour, and refresh tokens rotate on each use.
- An authorization covers one Space and is read-only unless the person approves writes. Every tool
  call is checked against a short-lived Space grant; revoking or cancelling the Run ends access.
- A process running as the same user can already read Knovum's data directory. The listener does
  not widen that boundary to web content or to other users.

## Review triggers

Any PR that changes capabilities, permissions, CSP, credentials, updater, Rust commands, file/network scopes, deep links, or window types requires explicit security review in the PR description.

## Reporting

For an internal deployment, report suspected vulnerabilities through the team's private security channel rather than a public issue. Include affected version, platform, reproduction steps, impact, and any relevant logs with secrets removed.
