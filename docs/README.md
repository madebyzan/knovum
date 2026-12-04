# Knovum documentation map

Use one authoritative document per concern.

## Start and contribute

- [README.md](../README.md) — project overview and quick start.
- [CONTRIBUTING.md](../CONTRIBUTING.md) — team contribution workflow.
- [AGENTS.md](../AGENTS.md) — repository contract for coding agents and AI-assisted work.
- [installation.md](installation.md) — developer setup and end-user installation expectations.
- [troubleshooting.md](troubleshooting.md) — common local/build/runtime failures.

## Architecture

- [system-architecture.md](system-architecture.md) — process/runtime topology, startup, storage, IPC, long-running work, security and platform lifecycle.
- [architecture.md](architecture.md) — source dependency direction and ownership boundaries.
- [desktop-foundation.md](desktop-foundation.md) — Tauri/desktop capability inventory and WebView boundary.
- [commands.md](commands.md) — command palette and shortcut contract.
- [data-ownership.md](data-ownership.md) — Store/SQLite/session ownership, forward migrations and `secrets.db` credential invariants.
- [spaces.md](spaces.md) — Space product model, capture behavior and persistence boundary.
- [creation-sources.md](creation-sources.md) — how a selected resource reaches a model: source forms, roles, capability negotiation.
- [knowledge.md](knowledge.md) — Spaces Knowledge, SQLx baseline, revision/citation/package contracts.
- [resource-export.md](resource-export.md) — export formats per resource kind, backend behavior, limitations and verification.
- [analytics.md](analytics.md) — anonymous startup telemetry worker and privacy boundaries.
- [platform-matrix.md](platform-matrix.md) — macOS/Windows behavior matrix.

## Product engineering standards

- [engineering-standards.md](engineering-standards.md) — development/review baseline and links to authoritative detailed rules.
- [ui-system.md](ui-system.md) — desktop visual language and Tailwind v4 token contract.
- [oss-first.md](oss-first.md) — open-source-first selection requirement.
- [dependency-policy.md](dependency-policy.md) — dependency lifecycle and maintenance policy.
- [local-models.md](local-models.md) — signed runtime vs explicit model-download ownership and model inventory.

## Packaging and release

- [packaging.md](packaging.md) — local/CI bundles and installer artifacts.
- [release.md](release.md) — production signing, notarization, updater and release procedure.

## Naming

- [naming-conventions.md](naming-conventions.md) — authoritative path, symbol, IPC and suffix naming policy.

The shipped data contracts and the forward-migration policy are defined in [data-ownership.md](data-ownership.md) and [knowledge.md](knowledge.md). Release prerequisites and acceptance belong to [release.md](release.md). Candidate-specific test reports, target-platform probes and dependency audits belong to the corresponding CI or release artifacts, rather than a second documentation tree.
