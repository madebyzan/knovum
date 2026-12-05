# Documentation Architecture & Canonical Glossary Pattern

Load this reference when organizing repository documentation or preventing naming drift after structural refactors.

## 1. One authoritative document per concern

Documentation drifts fastest when two files restate the same rules. Assign every cross-cutting concern one owning document and maintain a short map in `docs/README.md`:

- **Entry & workflow**: `README.md`, `CONTRIBUTING.md`, `AGENTS.md`.
- **Architecture & boundaries**: module ownership, dependency direction, runtime topology, data ownership.
- **Engineering standards**: quality gates, dependency policy, naming conventions.
- **Operations**: packaging, release procedure, troubleshooting.

Link to the owning section rather than duplicating rules across files.

## 2. Canonical cross-language glossary

In polyglot repositories (TypeScript + Rust + Python + SQL), concepts often diverge across layers. Maintain one glossary table in your naming document:

| Canonical concept  | Canonical paths / identifiers                   | Retired aliases (do not reintroduce) |
| ------------------ | ----------------------------------------------- | ------------------------------------ |
| Example capability | `src/features/billing/`, `backend/src/billing/` | `payments-v1`, `legacy_checkout`     |

Rules for glossary governance:

1. Keep directory names, module names, event namespaces, and permission identifiers aligned to one term per concept.
2. Mirror retired aliases into `bannedTerms` in your `docsIntegrity` config so legacy terminology cannot creep back into PRs.
3. Exempt only the glossary file itself via `allowBannedInFiles` when it lists retired aliases in a deprecation column.
