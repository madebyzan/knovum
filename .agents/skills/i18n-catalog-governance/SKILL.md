---
name: i18n-catalog-governance
description: Audit multi-locale JSON translation catalogs (single-file or nested directories: BCP-47 casing, file/key parity, placeholders, plurals, dead keys, dynamic-key prefixes) and prevent frontend unit/E2E tests from coupling selectors to rendered translated copy. Use when adding or refactoring UI translations, onboarding locales, fixing pluralization bugs, or hardening locale-independent test selectors. Do not use for single-language apps or prose translation copywriting.
compatibility: Requires Node.js >= 22
---

# i18n Catalog & Selector Governance

Keep multi-language JSON catalogs aligned with capability ownership, free of dead keys, safe across complex plural rules, and decoupled from brittle text-based test selectors.

## When to use

- Adding, moving, or renaming UI translation keys across single-file (`locales/en.json`) or nested (`locales/en/**/*.json`) catalogs.
- Onboarding a new language or verifying pluralization forms (e.g. Russian 3-form, Western European 2-form).
- Auditing dynamic key allowlists to ensure no broad prefix hides dead keys.
- Preventing unit and E2E tests from locating UI elements by rendered translated text.

## When NOT to use

- Single-language applications with no localization catalog.
- Authoring human prose translations without structural/completeness verification.

## Deterministic audits (run first)

Both scripts are read-only by default (exit `0` pass, `1` findings, `2` bad args/config) and support `--format text|json`:

1. **Multi-locale catalog completeness, plurals & dynamic-key audit**:

   ```bash
   node .agents/skills/i18n-catalog-governance/scripts/audit-i18n-catalog.mjs --root . --config i18n-guard.json --format json
   ```

   Auto-detects single-file (`en.json`) and nested directory (`en/**/*.json`) layouts. Verifies BCP-47 casing, cross-locale file & key parity, `camelCase` keys, `{param}` placeholder parity, plural form exhaustiveness (ignoring non-plural pipe titles like `"Settings | App"`), comment-safe static `t()`/`$t()` reachability, dead keys, and non-overlapping `>= 2`-segment dynamic prefixes.

2. **Locale-decoupled test selector audit (with ratchet baseline & inline exemptions)**:

   ```bash
   node .agents/skills/i18n-catalog-governance/scripts/audit-test-selectors.mjs --root . --dirs src,tests --format json
   ```

   Uses a lexical JS/TS scanner (`scripts/js-lexer.mjs`) to catch `.find()`/`.filter()` lookups matching `.text()`/`.html()`/`.textContent`/`.innerText`/`.innerHTML`, plus E2E `text=`/`:has-text(`/XPath `text()` selectors inside locator calls (without false-positiving on plain `"text=..."` fixture strings).
   - Prefer inline `// selector-guard-ignore: <reason>` for rare third-party exceptions (unused or reasonless directives fail).
   - For legacy debt, pass `--baseline <file>`: enforces a strict ratchet (flags stale/reduced entries) and tightens via `--update-baseline` (refuses increases without `--allow-increase`).

## Governance rules (Agent-owned)

1. **Align namespaces with capability ownership**: place messages under the owning feature; promote to `common` only when reused across unrelated features.
2. **Update all locales together**: never leave partial keys or compatibility aliases when renaming a namespace.
3. **Keep dynamic keys narrow**: prefer exact key lists over prefixes; never exempt a top-level namespace to silence one missing key.
4. **Select by contract, assert by meaning**: locate test elements via `data-testid`, ARIA roles/attributes, or structural selectors—never translated visible copy.

## On-demand resources

- `references/locale-governance-guide.md` — lazy loading, BCP-47 layout, pluralization pitfalls, and selector migration.
- `assets/i18n-guard.example.json` and `assets/selector-baseline.example.json` — configuration templates.
