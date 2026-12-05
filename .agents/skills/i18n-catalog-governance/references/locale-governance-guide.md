# Locale Catalog Governance Guide

Load this reference when organizing multi-language message catalogs, lazy loading, or dynamic key declarations.

## 1. BCP-47 directory layout & namespace derivation

Organize message fragments by locale and owning capability:

```text
src/locales/
├── en/
│   ├── common.json
│   └── billing/
│       └── invoice-editor.json   # -> billing.invoiceEditor.*
└── zh-CN/
    ├── common.json
    └── billing/
        └── invoice-editor.json
```

Use canonical BCP-47 casing (`en`, `zh-CN`, `zh-TW`, `pt-BR`, `ja`, `ko`, `fr`, `de`, `es`, `it`, `ru`). Derive namespaces automatically from file paths so UI ownership and translation ownership never diverge.

## 2. Eager base locale + lazy secondary locales

- Bundle the base fallback locale (`en`) eagerly so initial render and error boundaries never block on async locale fetches.
- Lazy-load secondary locales on demand (`ensureLocaleLoaded(locale)`) to keep startup bundles lean.
- Keep static locale resources separate from runtime i18n setup (`src/locales/` vs `src/foundation/i18n/`).

## 3. Dynamic key discipline

When keys are assembled at runtime (for example from a domain enum value):

- Prefer an explicit list of exact keys over prefix allowlists.
- When a prefix is unavoidable, require at least two dot-separated segments (e.g. `billing.status.`), zero overlap between prefixes, and verify every declaration still matches at least one key in the base catalog.

## 4. Pluralization pitfalls

- **Russian (`ru`)**: requires 3 plural forms (`one | few | many`)—a 2-form string silently renders wrong grammar for counts ending in 2–4.
- **Brazilian Portuguese (`pt-BR`)**: uses plural wording for zero (`0 tokens`), unlike French (`0 modèle`).
- Verify plural forms both structurally (form count per locale) and behaviorally in unit tests for `0`, `1`, `2`, `5`, `11`, `21`.
