# Open-Source-First Evaluation Rubric

Load this reference before adding a third-party dependency or introducing a custom subsystem.

## 1. Decision checklist

Document these five points in the PR description for every non-trivial capability:

1. **Capability & requirements**: what concrete problem is solved, what runtime/platform/security constraints apply?
2. **Candidates checked**: list 2–3 mature open-source options (and official framework/platform APIs).
3. **Selection rationale**: compare maintenance cadence, license compatibility, bundle/binary footprint, and API fit.
4. **Security & capability impact**: new network/filesystem/OS permissions, native build steps, or transitive supply-chain surface.
5. **Custom code boundary**: if writing custom code, state why existing OSS libraries fail the requirements (e.g. unmaintained, missing protocol feature, incompatible license) and keep custom glue minimal.

## 2. Anti-patterns to reject

- **Competing toolchains**: do not install ESLint + Prettier + Biome alongside Oxlint/Oxfmt, or two SQLite drivers (`rusqlite` + `sqlx`) in the same binary.
- **Rename-only wrappers**: consume mature vendor APIs directly unless a thin wrapper enforces a genuine security or typed-contract boundary.
- **Unpinned high-churn UI/editor/media ecosystems**: pin exact versions for tightly coupled suites (rich-text editors, canvas engines, PDF/media pipelines) so lockfile refreshes do not break peer assumptions silently.
