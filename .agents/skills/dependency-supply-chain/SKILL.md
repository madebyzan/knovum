---
name: dependency-supply-chain
description: Govern open-source-first dependency selection, exact pinning, version-family alignment, lockfile hygiene, license parity, and advisory-exception discipline across npm/pnpm, Cargo, and Python ecosystems. Use when adding or upgrading dependencies, reviewing Dependabot/security PRs, writing overrides or deny.toml ignores, or deciding between a library and a custom subsystem. Do not use for application architecture layering or runtime CSP/auth hardening.
---

# Dependency & Supply-Chain Governance

Keep the dependency graph small, deterministic, license-compliant, and auditable across JavaScript, Rust, and Python.

## When to use

- Evaluating whether to adopt an open-source dependency versus writing a custom subsystem.
- Triaging Dependabot PRs, transitive CVE overrides, or `cargo-deny` advisory exceptions.
- Enforcing banned packages, exact version pinning, package-family alignment, and lockfile/LICENSE hygiene.

## When NOT to use

- Internal module layering or code structure refactoring (use `architecture-guardrails`).
- Designing CI caching or runner matrices (use `ci-quality-pipeline`).

## Deterministic audit (run first)

```bash
node .agents/skills/dependency-supply-chain/scripts/audit-dep-policy.mjs --root . --config dep-policy.json --format json
```

Checks (read-only; exit `0` pass, `1` policy violation, `2` bad args/config):
- Banned packages absent from `package.json` (`dependencies` & `devDependencies`).
- Sensitive packages exact-pinned (no `^`, `~`, `*`, or loose ranges).
- Version-aligned package families share one exact version (e.g. `@tiptap/*`).
- Every `[advisories] ignore` entry in `deny.toml` includes a non-empty `reason`.
- Required lockfiles exist and mirrored `LICENSE` files match the repository root byte-for-byte.
- Optional `minimumReleaseAge` presence check in `pnpm-workspace.yaml`.

## Decision workflow (Agent-owned)

1. **Before adding a dependency or custom subsystem**: evaluate capability bounds, mature OSS candidates, maintenance health, license compatibility, and transitive risk (see `references/oss-first-evaluation.md`). Never add a competing toolchain (e.g. ESLint alongside Oxlint) or a rename-only vendor wrapper.
2. **When handling a security advisory**:
   - First try upgrading the direct/locked dependency within supported ranges.
   - If a transitive patch requires an `override`, constrain it within the existing major range and record the exact removal trigger.
   - Only add a `deny.toml` ignore when the vulnerable code path is provably unreachable in this build; document the exact unaffected call path and which upstream upgrade retires the ignore.
3. **Never silence advisories blindly**: Dependabot PRs are signals, not automatic approvals—verify release notes, breaking changes, and lockfile diffs.

## On-demand resources

- Read `references/oss-first-evaluation.md` for the OSS-First evaluation rubric and PR template checklist.
- Read `references/lockfile-and-advisory-policy.md` for cooldown (`minimumReleaseAge`), override rules, and Dependabot grouping patterns.
- Copy `assets/dep-policy.example.json` to configure `audit-dep-policy.mjs`.
