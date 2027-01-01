# Security

Knovum is a local-first desktop knowledge workspace with access to local Spaces, user files, provider credentials, loopback HTTP/MCP services, and OS capabilities. Security boundaries are enforced as part of the product architecture.

## Security expectations

- Grant the minimum Tauri capability and scope required by the current feature.
- Keep Shell, arbitrary filesystem, HTTP/WebSocket, updater, and custom command permissions closed until an explicit feature needs them.
- Store API keys, provider credentials, and local gateway tokens only in Knovum's dedicated isolated secrets databases (`secrets.db` and `local_gateway.db`, managed by `src-tauri/src/secrets/store.rs` and `src-tauri/src/local_gateway/database.rs` with owner-only `0600` file-mode isolation on Unix). Exclude them from backups, restrict reads to the privileged Rust core, and never log them or expose them to Tauri Store, `localStorage`, Pinia, query caches, the Python agent sidecar, or external MCP clients.
- Validate all external input: deep links, files, network payloads, IPC payloads, persisted schema data, and user-entered paths or URLs.
- Keep CSP changes narrow and review every new origin.
- Verify pinned SHA-256 digests for downloaded runtime/model archives, and never bypass signature verification for production updates.
- Never commit signing certificates, updater private keys, API secrets, private registry credentials, or local `.env` values.

## Security-sensitive changes

Any PR that changes capabilities, permissions, CSP, credentials, loopback gateway auth, updater behavior, Rust commands, file or network scopes, deep links, or window types must call out the security impact in the PR description. Reviewers should verify the narrowest capability and data-access boundary that supports the change.

## Reporting a vulnerability

**Do not disclose suspected vulnerabilities in public Issues, Discussions, pull requests, or commit messages.**

Use [GitHub's private vulnerability reporting form](https://github.com/madebyzan/knovum/security/advisories/new). This repository must have Private Vulnerability Reporting enabled in **Settings → Code security and analysis** for the form to accept reports. The private form uses the structured fields in `.github/VULNERABILITY_REPORT.yml`.

If the form is unavailable, contact the repository maintainer privately through [the maintainer's GitHub profile](https://github.com/madebyzan) and ask for a secure disclosure route. Do not include vulnerability details in a public message.

A useful report includes the affected version or commit, platform, prerequisites, safe reproduction steps, realistic security impact, and supporting evidence. Remove credentials, tokens, private file paths, and personal data from logs. Do not access, modify, or extract data that does not belong to you while validating a report.

Knovum does not currently offer a bug-bounty program or promise a response-time SLA. The maintainer will review good-faith reports and coordinate remediation and disclosure with the reporter.
