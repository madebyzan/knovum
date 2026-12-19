---
name: knovum-desktop-ui
description: Design and build Knovum Vue 3 desktop UI, Settings panes, dialogs, and 11-locale i18n catalogs. Use when authoring or polishing .vue components, CSS, layouts, dialogs, or src/locales/ translations.
---

# Knovum Desktop UI & i18n

Read `DESIGN.md` first for Knovum's visual system, color/spacing tokens, dialog widths, and `src/shared/ui/` selection rules. `DESIGN.md` is linted by `@google/design.md` (`pnpm check:design`), and every token class/variable in `src/` is verified by `node scripts/checks/frontend-audit.mjs` against `src/styles/tokens.css`.

## Vue 3 & Reka UI Contracts

1. **Composition API only**: `<script setup lang="ts">`, stay within the 280 non-blank line Vue budget, and keep templates declarative.
2. **`exactOptionalPropertyTypes` hygiene**: when forwarding optional boolean props to Reka UI primitives (e.g., `TabsTrigger`, `SelectItem`), coerce `:disabled="item.disabled ?? false"`.
3. **Never touch `@tauri-apps/*` anywhere under `src/` outside the desktop/IPC facades**: route desktop API calls through `src/foundation/desktop/*` and IPC calls through `src/foundation/ipc/invoke-command.ts`, `listen-event.ts`, and `channel.ts` (`presentation/` and `.vue` files must go through capability operations).
4. **Testing Reka UI & Settings headers**:
   - Activate Reka UI `TabsTrigger` with `trigger("mousedown", { button: 0 })` (not `click`).
   - Stub `UiSettingsHeaderActions` in isolated unit mounts (`{ template: '<div><slot /></div>' }`) so teleported header pills/buttons render without `#settings-header-actions`.
   - Never query UI elements in tests by translated display text; use `data-testid` or ARIA roles.

## 11-Locale i18n Rules (`src/locales/`)

Knovum ships 11 locales (`zh-CN`, `zh-TW`, `en`, `ja`, `ko`, `fr`, `de`, `es`, `pt-BR`, `it`, `ru`). Update all 11 together with zero dead keys.

- **vue-i18n syntax hazards**: never put raw `@`, `{`, `}`, or `<TAG>` inside plain message strings (`@` triggers linked-message parsing, `{}` breaks placeholder parity, `<...>` emits intlify HTML warnings).
- **Pipe-delimited plural form counts**:
  - 1 form: `zh-CN`, `zh-TW`, `ja`, `ko`
  - 2 forms (`singular | plural`): `en`, `de`, `es`, `fr`, `it`, `pt-BR`
  - 3 forms (`1 | 2-4 | 5+`): `ru`
- **Verify in <1s**:
  ```bash
  node scripts/checks/frontend-audit.mjs --changed
  pnpm exec vitest run src/foundation/i18n/__tests__/locale-completeness.test.ts
  ```
