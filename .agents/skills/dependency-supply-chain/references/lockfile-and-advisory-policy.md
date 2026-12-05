# Lockfile, Override, and Security Advisory Policy

Load this reference when configuring `pnpm-workspace.yaml`, `deny.toml`, or `.github/dependabot.yml`.

## 1. Supply-chain cooldown (`minimumReleaseAge`)

Configure `minimumReleaseAge` in `pnpm-workspace.yaml` so freshly published packages wait out the initial compromise window before resolution. Only add targeted `minimumReleaseAgeExclude` entries when a release fixes an active security advisory—never to chase routine patch bumps.

## 2. Scoped transitive overrides

When patching a vulnerable transitive dependency via `pnpm.overrides`:

- Stay within the dependent's declared major semver range (e.g. `"undici@^7": ">=7.30.1 <8"`).
- Document in comments or policy docs: (a) the advisory ID, (b) why direct dependents cannot yet be bumped, and (c) the exact condition under which the override will be removed.

## 3. Cargo `deny.toml` advisory exceptions

Every `[advisories] ignore` entry must include a structured `reason` explaining:

1. Which direct dependency pulls in the vulnerable crate.
2. Why the vulnerable API/feature path is unreachable in this repository's build.
3. Which upstream upgrade retires the entry.

Enforce this mechanically with `audit-dep-policy.mjs` (`deny-ignore-requires-reason`).

## 4. Dependabot grouping

Group tightly coupled ecosystems in `.github/dependabot.yml` (for example `@tiptap/*`, `webdriverio` + `@wdio/*`, `candle-*`) so version-aligned families arrive as one coherent PR rather than N broken partial bumps.
