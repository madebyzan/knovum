---
name: i18n-catalog-governance
description: Audit multi-locale JSON translation catalogs for BCP-47 directory casing, cross-locale file and key parity, placeholder matching, plural-form exhaustiveness, static key reachability, dead keys, and dynamic-key prefix hygiene. Use when adding or refactoring UI translations, adding new locales, fixing pluralization bugs, or auditing i18n completeness. Do not use for single-language apps or copywriting translation itself.
---

# i18n Catalog Governance

Keep multi-language JSON catalogs aligned with capability ownership, free of dead keys, and safe across complex plural rules.

## When to use

- Adding, moving, or renaming UI translation keys across multiple locale directories.
- Onboarding a new language or verifying pluralization forms (e.g. Russian 3-form, Western European 2-form).
- Auditing dynamic key allowlists to ensure no broad wildcard prefix hides dead keys.

## When NOT to use

- Single-language applications.
- Authoring human prose translations without structural/completeness verification.

## Deterministic audit (run first)

```bash
node .agents/skills/i18n-catalog-governance/scripts/audit-i18n-catalog.mjs --root . --config i18n-guard.json --format json
```

Checks (read-only; exit `0` pass, `1` findings, `2` bad args/config):
- **BCP-47 directory casing**: lowercase language (`en`), optional TitleCase script (`Hans`), optional UPPERCASE region (`CN`, `BR`).
- **Cross-locale parity**: every locale contains the exact same JSON module files and flattened message keys as `baseLocale`.
- **Key naming**: message keys follow `camelCase` (excluding configured `rawKeyNamespaces` keyed by serialized domain enums).
- **Placeholder parity**: every `{variable}` placeholder in `baseLocale` matches across all locales.
- **Plural exhaustiveness**: keys using `pluralSeparator` (` | `) supply the required form count per locale (e.g. 3 forms in `ru`, 1–2 in `fr`/`de`/`es`/`pt-BR`/`it`).
- **Static & dynamic reachability**: static `t("...")` / `$t("...")` calls resolve to real keys; dynamic key declarations contain no duplicates, no overlapping prefixes, require `>= 2` dot segments per prefix, and resolve to real catalog entries.

## Governance rules (Agent-owned)

1. **Align namespaces with capability ownership**: place messages under the feature that owns the UI, promoting to `common` only when reused across unrelated features.
2. **Update all locales together**: never leave partial keys or compatibility aliases when renaming a namespace.
3. **Keep dynamic keys narrow**: prefer exact dynamic key lists over prefixes; never exempt a top-level namespace (e.g. `settings.`) to silence one missing key.

## On-demand resources

- Read `references/locale-governance-guide.md` for lazy-loading architecture, BCP-47 layout, and pluralization notes.
- Copy `assets/i18n-guard.example.json` to configure `audit-i18n-catalog.mjs`.
