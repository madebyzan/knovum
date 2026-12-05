# Documentation Architecture & Canonical Glossary Pattern

Load this reference when organizing repository documentation or preventing naming drift across multi-language codebases.

## 1. One authoritative document per concern

Documentation drifts fastest when two files restate the same rules. Assign every cross-cutting concern exactly one owning document and maintain a short index in `docs/README.md`:

- **Entry & workflow**: `README.md`, `CONTRIBUTING.md`, `AGENTS.md`.
- **Architecture & boundaries**: module ownership, dependency direction, runtime topology, data ownership.
- **Engineering standards**: quality gates, dependency policy, naming conventions.
- **Operations**: packaging, release procedure, troubleshooting.

When a secondary document touches another concern, link to the authoritative section instead of copying rules.

## 2. Canonical cross-language glossary

In polyglot repositories (e.g., TypeScript + Rust + Python + SQL), concepts often split into incompatible names across layers. Maintain a single glossary table in your naming document:

| Canonical concept | Canonical paths / identifiers | Retired aliases (do not reintroduce) |
| ----------------- | ----------------------------- | ------------------------------------ |
| Example capability | `src/features/billing/`, `backend/src/billing/` | `payments-v1`, `legacy_checkout` |

Rules for glossary governance:

1. **One concept, one identifier**: keep directory names, module names, event namespaces, and permission files aligned.
2. **Enforce retirement mechanically**: mirror every retired alias into `bannedTerms` in your docs-guard config so old terminology cannot creep back into PRs or docs.
3. **Exempt only the glossary table**: list the glossary file in `allowBannedInFiles` only if it explicitly records retired terms in a deprecation column.

## 3. Same-PR documentation updates

Update authoritative docs in the same PR whenever changing:

- Layer boundaries or module ownership
- Persisted schemas or migration rules
- Security permissions, IPC contracts, or public CLI flags
- Packaging or release procedures

Run `check-docs-integrity.mjs` in the fast static CI stage so broken paths fail in seconds rather than silently rotting.
