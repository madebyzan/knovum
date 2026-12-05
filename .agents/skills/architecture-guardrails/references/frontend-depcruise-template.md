# Frontend Dependency & Static Tooling Templates

Load this reference when configuring `dependency-cruiser`, `oxlint`, or `knip` to enforce frontend boundaries mechanically.

## 1. `dependency-cruiser` core rule templates

Add these rules to `.dependency-cruiser.cjs` and adapt paths to your repository:

```js
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      from: {},
      to: { circular: true },
    },
    {
      name: "no-cross-feature-imports",
      comment: "Features are isolated vertical slices and cannot import sibling features.",
      severity: "error",
      from: { path: "^src/features/([^/]+)/" },
      to: { path: "^src/features/", pathNot: "^src/features/$1/" },
    },
    {
      name: "features-do-not-import-app-or-shell",
      severity: "error",
      from: { path: "^src/features/" },
      to: { path: "^src/(?:app|shell)/" },
    },
    {
      name: "no-feature-deep-penetration",
      comment: "App composition may only import top-level public feature entrypoints.",
      severity: "error",
      from: { path: "^src/app/" },
      to: { path: "^src/features/[^/]+/[^/]+/" },
    },
    {
      name: "headless-core-is-framework-free",
      severity: "error",
      from: { path: "^src/features/[^/]+/core/", pathNot: "__tests__" },
      to: { path: "^node_modules/(?:vue|react|pinia|@vueuse)/" },
    },
  ],
};
```

## 2. Oxlint guardrails

Use Oxlint (avoid stacking ESLint + Prettier when Oxc covers both) for fast syntax and boundary checks:

- Cap complexity at `10` and authored TS/Vue `<script>` blocks at `250` effective lines.
- Set `no-console: "error"` on production `src/**/*.{ts,tsx,vue}` (excluding `__tests__/**`) so structured logging is enforced.
- Use `no-restricted-imports` to confine raw transport/IPC/SDK APIs (`invoke`, `listen`, `emit`, or desktop SDKs) to a single typed wrapper module inside `src/foundation/`.

## 3. Knip dead-code & dead-contract detection

- Do **not** hide generated contracts behind `ignoreIssues` in `knip.json`.
- Keeping `src/shared/contracts/generated/**` checked by Knip catches stale backend DTOs as soon as the frontend stops consuming them.
- Ignore standalone portable tooling directories (such as `.agents/skills/**`) in `knip.json` if Knip scans the repository root.
