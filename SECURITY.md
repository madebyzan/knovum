# Security

Knovum is a desktop application with access to local repositories, team data, credentials, files, and OS capabilities. Security boundaries are part of the product architecture.

## Security expectations

- Grant the minimum Tauri capability and scope required by the current feature.
- Keep Shell, arbitrary filesystem, HTTP/WebSocket, updater, and custom command permissions closed until an explicit feature needs them.
- Store tokens and credentials only in the OS credential store. Never log them or persist them in Tauri Store, localStorage, SQLite, Pinia, or query caches.
- Validate all external input: deep links, files, network payloads, IPC payloads, persisted schema data, and user-entered paths/URLs.
- Keep CSP changes narrow and review every new origin.
- Do not bypass certificate or signature verification for production updates.
- Do not commit signing certificates, updater private keys, API secrets, private registry credentials, or local `.env` values.

## Security-sensitive changes

Any PR that changes capabilities, permissions, CSP, credentials, updater behavior, Rust commands, file or network scopes, deep links, or window types must call out the security impact in the PR description. Reviewers should verify the narrowest capability and data-access boundary that supports the change.

## Reporting a vulnerability

**Do not disclose suspected vulnerabilities in public Issues, Discussions, pull requests, or commit messages.**

Use [GitHub's private vulnerability reporting form](https://github.com/madebyzan/knovum/security/advisories/new). This repository must have Private Vulnerability Reporting enabled in **Settings → Code security and analysis** for the form to accept reports. The private form uses the structured fields in `.github/VULNERABILITY_REPORT.yml`.

If the form is unavailable, contact the repository maintainer privately through [the maintainer's GitHub profile](https://github.com/madebyzan) and ask for a secure disclosure route. Do not include vulnerability details in a public message.

A useful report includes the affected version or commit, platform, prerequisites, safe reproduction steps, realistic security impact, and supporting evidence. Remove credentials, tokens, private file paths, and personal data from logs. Do not access, modify, or extract data that does not belong to you while validating a report.

Knovum does not currently offer a bug-bounty program or promise a response-time SLA. The maintainer will review good-faith reports and coordinate remediation and disclosure with the reporter.
