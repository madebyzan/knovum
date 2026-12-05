# Tailwind v4 Scope & CSS Token Guardrails

Load this reference when hardening CSS build scope and design-token namespaces in frontend repositories.

## 1. Scope Tailwind v4 class detection explicitly

In repositories containing native backends, packaging scripts, docs, or build evidence alongside frontend code, restrict Tailwind CSS v4 scanning to the frontend source tree using `@import "tailwindcss" source("../src");` (or `@source`).

This prevents Rust files, packaging fixtures, or documentation prose from polluting CSS bundles or slowing incremental builds.

## 2. Enforce canonical CSS custom property namespaces

Prevent ad-hoc CSS variables from accumulating by declaring an explicit namespace regex in your token stylesheet test or `audit-file-budget.mjs` `cssTokenRules`:

```json
{
  "cssTokenRules": [
    {
      "file": "src/styles/tokens.css",
      "allowedPattern": "^--(?:color-(?:surface|fg|stroke|content)-|text-|tracking-|spacing-|font-|radius-|shadow-|ease-|blur-|app-)"
    }
  ]
}
```

## 3. Ban `@apply` inside `<style scoped>`

In Vue/Tailwind v4 projects, avoid `@apply` inside `<style scoped>` blocks: it duplicates utility CSS per component and breaks clean token composition. Enforce this deterministically via `audit-frontend-structure.mjs` (`forbidScopedApply: true`).
