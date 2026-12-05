---
name: i18n-catalog-governance
description: Audit multi-locale JSON translation catalogs (single-file or nested directories) for BCP-47 casing, cross-locale file and key parity, {var} placeholder matching, pipe-delimited plural exhaustiveness (vue-i18n style), comment-safe static t()/$t() reachability, dead keys, and dynamic-key prefix hygiene. Use when adding or refactoring UI translations, onboarding locales, or auditing JSON i18n completeness. Do not use for single-language apps, ICU MessageFormat/Fluent (.ftl) catalogs, or prose translation copywriting.
compatibility: Requires Node.js >= 20
---

# i18n Catalog Governance

Keep multi-language JSON catalogs aligned with capability ownership, free of dead keys, and safe across complex plural rules.

## When to use

- Adding, moving, or renaming UI translation keys across single-file (`locales/en.json`) or nested (`locales/en/**/*.json`) JSON catalogs.
- Onboarding a new language or verifying pipe-delimited pluralization forms (e.g. Russian 3-form, Western European 2-form in `vue-i18n`-style catalogs).
- Auditing dynamic key allowlists to ensure no broad prefix hides dead keys.

## When NOT to use

- Single-language applications with no localization catalog.
- ICU MessageFormat (`{count, plural, ...}`), Fluent (`.ftl`), or `i18next` suffix-based (`_one`/`_other`) plural catalogs without custom adapter rules.
- Authoring human prose translations without structural/completeness verification.

## Deterministic audit (run first)

Read-only (exit `0` pass, `1` findings, `2` bad args/config) and supports `--format text|json`:

```bash
node .agents/skills/i18n-catalog-governance/scripts/audit-i18n-catalog.mjs --root . --config i18n-guard.json --format json
```

Auto-detects single-file (`en.json`) and nested directory (`en/**/*.json`) layouts. Verifies BCP-47 casing, cross-locale file & key parity, `camelCase` keys, `{param}` placeholder parity, plural form exhaustiveness (ignoring non-plural pipe titles like `"Settings | App"`), lexical comment-safe static `t()`/`$t()` reachability, dead keys, and non-overlapping `>= 2`-segment dynamic prefixes.

## Governance rules (Agent-owned)

1. **Align namespaces with capability ownership**: place messages under the owning feature; promote to `common` only when reused across unrelated features.
2. **Update all locales together**: never leave partial keys or compatibility aliases when renaming a namespace.
3. **Keep dynamic keys narrow**: prefer exact key lists over prefixes; never exempt a top-level namespace to silence one missing key.

## On-demand resources

- `references/locale-governance-guide.md` — lazy loading, BCP-47 layout, and pluralization pitfalls.
- `assets/i18n-guard.example.json` — configuration template.
