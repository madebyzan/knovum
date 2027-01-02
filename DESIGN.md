---
version: alpha
name: Knovum Desktop Design System
description: Local-first macOS-native desktop AI knowledge workbench design tokens and UI contracts backed by src/styles/tokens.css.
colors:
  primary: "#242529"
  on-primary: "#FAFAFB"
  accent: "#2563EB"
  on-accent: "#FFFFFF"
  accent-subtle: "#EDF3FE"
  surface-chrome: "#EFEFF0"
  surface-canvas: "#FAFAFB"
  surface-raised: "#FFFFFF"
  surface-muted: "#F6F6F8"
  surface-panel: "#F9F9FB"
  surface-control: "#EAEBED"
  fg-primary: "#242529"
  fg-secondary: "#5B5D66"
  fg-tertiary: "#6B6D76"
  success: "#15803D"
  success-subtle: "#EDFBF2"
  warning: "#B45309"
  warning-subtle: "#FEF8EC"
  danger: "#B91C1C"
  danger-subtle: "#FEF2F2"
typography:
  display:
    fontFamily: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI Variable", "Segoe UI", sans-serif
    fontSize: 24px
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: -0.012em
  title:
    fontFamily: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI Variable", "Segoe UI", sans-serif
    fontSize: 17px
    fontWeight: 600
    lineHeight: 1.29
    letterSpacing: -0.012em
  title-sm:
    fontFamily: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI Variable", "Segoe UI", sans-serif
    fontSize: 15px
    fontWeight: 600
    lineHeight: 1.33
    letterSpacing: -0.012em
  body-lg:
    fontFamily: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI Variable", "Segoe UI", sans-serif
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.43
  body:
    fontFamily: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI Variable", "Segoe UI", sans-serif
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.54
  label:
    fontFamily: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI Variable", "Segoe UI", sans-serif
    fontSize: 13px
    fontWeight: 500
    lineHeight: 1.38
  caption:
    fontFamily: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI Variable", "Segoe UI", sans-serif
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.33
  caption-sm:
    fontFamily: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI Variable", "Segoe UI", sans-serif
    fontSize: 11px
    fontWeight: 400
    lineHeight: 1.27
  mono:
    fontFamily: ui-monospace, "SFMono-Regular", "Cascadia Mono", Consolas, monospace
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.5
spacing:
  unit: 4px
  gutter: 8px
  control-sm: 28px
  control-md: 32px
  control-lg: 36px
  toolbar: 44px
  setting-row-min: 52px
  dialog-form: 460px
  dialog-code: 540px
  settings-max: 832px
rounded:
  control: 6px
  section-inner: 9px
  panel: 10px
  dialog: 12px
  pill: 999px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    height: "{spacing.control-md}"
  button-secondary:
    backgroundColor: "{colors.surface-control}"
    textColor: "{colors.fg-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    height: "{spacing.control-md}"
  button-accent:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    height: "{spacing.control-md}"
  settings-section:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.fg-primary}"
    typography: "{typography.body-lg}"
    rounded: "{rounded.panel}"
    height: "{spacing.setting-row-min}"
  inset-code:
    backgroundColor: "{colors.surface-muted}"
    textColor: "{colors.fg-primary}"
    typography: "{typography.mono}"
    rounded: "{rounded.section-inner}"
    padding: "{spacing.gutter}"
  dialog-form:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.fg-primary}"
    typography: "{typography.title-sm}"
    rounded: "{rounded.dialog}"
    width: "{spacing.dialog-form}"
  dialog-code:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.fg-primary}"
    typography: "{typography.title-sm}"
    rounded: "{rounded.dialog}"
    width: "{spacing.dialog-code}"
  badge-accent:
    backgroundColor: "{colors.accent-subtle}"
    textColor: "{colors.accent}"
    typography: "{typography.caption-sm}"
    rounded: "{rounded.pill}"
  badge-success:
    backgroundColor: "{colors.success-subtle}"
    textColor: "{colors.success}"
    typography: "{typography.caption-sm}"
    rounded: "{rounded.pill}"
  notice-warning:
    backgroundColor: "{colors.warning-subtle}"
    textColor: "{colors.warning}"
    typography: "{typography.caption}"
    rounded: "{rounded.control}"
  alert-danger:
    backgroundColor: "{colors.danger-subtle}"
    textColor: "{colors.danger}"
    typography: "{typography.caption}"
    rounded: "{rounded.control}"
  window-chrome:
    backgroundColor: "{colors.surface-chrome}"
    textColor: "{colors.fg-secondary}"
    typography: "{typography.label}"
    height: "{spacing.toolbar}"
    padding: "{spacing.gutter}"
  workspace-canvas:
    backgroundColor: "{colors.surface-canvas}"
    textColor: "{colors.fg-primary}"
    typography: "{typography.body}"
    width: "{spacing.settings-max}"
  muted-meta:
    backgroundColor: "{colors.surface-panel}"
    textColor: "{colors.fg-tertiary}"
    typography: "{typography.caption-sm}"
    rounded: "{rounded.control}"
---

# Knovum Desktop Design System

## Overview

Knovum is a local-first desktop AI knowledge workbench designed to feel like a calm, precision-crafted native macOS instrument. Application chrome recedes behind cool-neutral surfaces, whisper-soft hairline strokes, and restrained typography so user knowledge—canvas nodes, documents, citations, and structured graphs—commands attention.

Runtime CSS variables live in `src/styles/tokens.css` and `src/styles/app.css`; reusable primitives live in `src/shared/ui/`. Every `surface-*`, `fg-*`, `stroke-*`, and `--knovum-*` reference in `src/` is mechanically verified by `scripts/checks/frontend-audit.mjs`, and this file is mechanically linted by `@google/design.md` (`designmd lint DESIGN.md`).

## Colors

All semantic color tokens automatically adapt between light mode, `:root[data-theme="dark"]`, high-contrast mode (`prefers-contrast: more`), and inactive window states (`data-window-active="false"`). Never hardcode raw hex values in `.vue` files or invent unverified token names.

- **Solid Neutral Ink (`bg-surface-inverse` / `text-fg-inverse`):** Primary committing buttons use charcoal on light and off-white on dark, marking the single primary action without painting accent blue everywhere.
- **Signal Blue Accent (`bg-surface-accent` / `text-fg-accent` / `border-stroke-accent`):** Reserved strictly for keyboard focus rings (`border-stroke-focus`), active switches, selections (`bg-surface-selected`), links, and subtle active-protocol badges (`bg-surface-accent-subtle`).
- **Surface Layers (`bg-surface-chrome`, `bg-surface-canvas`, `bg-surface-raised`, `bg-surface-muted`, `bg-surface-panel`, `bg-surface-control`):** Window sidebar → page canvas → raised Settings cards → borderless muted insets (code blocks, endpoint rows, collapsible disclosures) → interactive control fills (`hover:bg-surface-control-hover`).
- **Ink & Hairline Strokes (`text-fg-primary`, `text-fg-secondary`, `text-fg-tertiary`, `border-stroke-default`, `border-stroke-divider`, `border-stroke-strong`):** Three-step readable ink hierarchy paired with subtle translucent borders.
- **Functional States:** `bg-surface-success-subtle` / `text-fg-success` for running/allowed states; `bg-surface-warning-subtle` / `border-stroke-warning` / `text-fg-warning` for calm important reminders (such as one-time token notices); `bg-surface-danger-subtle` / `border-stroke-danger` / `text-fg-danger` strictly for validation errors, failed runtime states, and destructive actions.

## Typography

Knovum uses native OS sans (`font-sans`) for chrome and prose, and native monospace (`font-mono`) strictly for ports, URLs, token prefixes, JSON payloads, and CLI commands. Always add `tabular-nums` to ports, counters, timestamps, and countdowns.

- **Scale:** `text-display` (hero metrics) → `text-title` (Settings `<h1>`, `tracking-title`) → `text-title-sm` (section & dialog titles) → `text-body-lg` (`PreferenceField` labels) → `text-body` (pane descriptions) → `text-label` (buttons, tabs, inputs, list titles) → `text-caption` (setting descriptions, dialog form labels, code blocks) → `text-caption-sm` (badges, inline errors, timestamps, helper hints).
- **Adaptive sizing:** All text tokens scale via `:root[data-text-size="small|default|large"]` in `src/styles/tokens.css`.

## Layout

- **Settings Navigation (5 Balanced Groups):** `general` (外观/通知/快捷键), `ai` (模型路由/AI 服务商/本地模型/音色管理), `integrations` (桌面 Agent/扩展/本地接入), `data` (备份/对象存储/已归档空间), `information` (AI 用量/关于).
- **Content Measure & Rhythm:** Settings panes center inside `max-w-208` (`832px`) with `px-10 pt-10 pb-20` and `space-y-6` section rhythm; intro paragraphs cap at `max-w-2xl`.
- **Density Tokens:** Always bind control heights and setting rows to `--knovum-control-height-sm`, `--knovum-control-height-md`, `--knovum-control-height-lg`, and `--knovum-setting-min-height` so compact/comfortable preferences stay synchronized.
- **Progressive Disclosure:** Collapse secondary/advanced allowlists when empty and consolidate peer lists (such as Clients and Activity Logs) into `reka-ui`'s native `TabsList` bar instead of stacking tall empty cards.

## Elevation & Depth

Depth relies on tonal layering and crisp hairlines rather than heavy drop shadows.

- **Shadows:** `--shadow-control` on buttons and active segmented pills; `--shadow-panel` on floating panels; `--shadow-popover` on menus/selects (`material-overlay` frosted backdrop); `--shadow-dialog` on modal overlays.
- **Stacking Bands (`src/shared/ui/ui-classes.ts`):** Dialogs `z-40`/`z-50`, dictation `z-60`, confirmations `z-80`/`z-90`, tooltips `z-100`.
- **Canvas Invariant:** Canvas node surfaces must never use `material-overlay`, `shadow-popover`, or `shadow-dialog` (enforced by `scripts/checks/frontend-audit.mjs`).
- **Motion:** Standardize all transitions on tokens in `src/styles/tokens.css` and shared presets in `src/styles/motion.css`: `--knovum-motion-fast` (`100ms`, controls), `--knovum-motion-base` (`160ms`, fades/floats/skeleton exit), and `--knovum-motion-panel` (`240ms`, sidebars/drawers), paired with `--ease-standard` (`cubic-bezier(0.22, 0.72, 0, 1)`), `--ease-panel`, `--ease-loop`, `--ease-decelerate`, and `--ease-exit`. Never hardcode `cubic-bezier(...)` in `.vue` files; use `<Transition name="ui-fade|ui-fade-fast|ui-float|ui-swap">` for standard transitions. Global `prefers-reduced-motion` disables transitions automatically.

## Shapes

- **Controls & Inputs (`rounded-md`, `6px`):** Buttons, inputs, selects, dropdown menu items, and segmented tabs.
- **Panels & Settings Sections (`rounded-panel`, `10px`):** Grouped preference sections, popovers, and submenus.
- **Dialogs (`rounded-xl`, `12px`):** Modal containers via `UiDialog.vue`.
- **Status Pills (`rounded-full`):** Compact live status indicators (with a `size-1.5` semantic dot) in `UiSettingsHeaderActions`.

## Components

Always compose from `src/shared/ui/` before creating bespoke markup:

- **`UiButton.vue`:** `primary` for the single committing action, `secondary` for sibling toolbar buttons, `ghost` for dialog Cancel buttons and quiet utilities, `danger` / `dangerSubtle` for destructive confirmations.
- **`UiDialog.vue`:** Form modals stay tight (`max-w-[460px]`, single-column `space-y-4`, quiet `text-caption font-medium text-fg-secondary` field labels, autofocus primary input, `variant="ghost"` cancel). Code/JSON snippet modals use `max-w-[540px]`. Never stretch 3-field forms to `720px`.
- **`UiSettingsSection.vue` + `PreferenceField.vue` + `UiSettingsHeaderActions.vue`:** Keep `PreferenceField` rows clean without left icons. Place live pane status or pane-level actions in `UiSettingsHeaderActions` aligned with `<h1>`. Use borderless `bg-surface-muted/60` inset strips (`divide-stroke-divider`) for live endpoints—never bordered cards nested inside a card.
- **`UiSegmentedTabs.vue` vs `UiSelect.vue`:** Use `UiSegmentedTabs` for 2-option binary switches with a quiet 1-line hint below—never oversized blue-bordered radio cards. Use `UiSelect` (with built-in `option.description`) for 3+ options or labels that lengthen in European locales.
- **`UiDropdownMenu.vue`:** Keep list rows to a crisp 2-line hierarchy with at most one primary inline action plus a `⋯` dropdown menu (`separator: true` before `destructive: true` items) instead of 4–5 adjacent icon buttons.
- **`UiTooltip.vue` & `UiIconButton.vue`:** Use `UiTooltip` (or `UiIconButton` with `tooltip` / `shortcut`) for icon-only actions, compact icon triggers, and shortcut-bound controls instead of native browser `title` attributes; always pass `:shortcut` when the action has a real keyboard shortcut. Skip tooltips on self-evident close/clear `×` buttons and controls that already display their full text label.
- **`UiToaster.vue` & `toast.ts`:** Route every transient notification through `src/shared/ui/toast.ts` (never import `vue-sonner` directly in features or build bespoke floating error banners). `UiToaster.vue` anchors desktop notifications at `top-right` below the titlebar (`48px` top offset, `z-95` above dialogs/confirmations and below tooltips), using `material-overlay`, Lucide `1.6` semantic icons, hover-revealed inset close buttons, desktop-calibrated dwell durations (`2.8s` success, `4.2s` info, `5.5s` warning, `6s–8s` error/action), and automatic error/warning deduplication. Stay quiet like native desktop software: omit success toasts when the UI itself already reflects the change immediately (settings toggles, list CRUD, shortcut edits, inline button checkmarks), reserving toasts for async errors/warnings, off-screen/disk completions, and actionable notices.
- **Code & API Previews:** Anchor `CopyButton` (`src/foundation/desktop/CopyButton.vue`) inside the top-right corner of the code frame. Put parameter hints as inline `//` comments in the displayed preview while copying strict valid JSON/commands.
- **Loading, Activity & Placeholders (`UiSpinner`, `UiActivityMark`, `UiShimmerText`, `UiSkeleton`, `UiProgress`, `useDelayedLoading`):** Every loading state maps to one canonical primitive (enforced by `scripts/checks/frontend-audit.mjs`):
  - **`UiSpinner.vue`:** The sole spinner and compact radial progress ring across the entire app (including `UiButton` and `UiToaster`)—calm constant-velocity hairline arc (`0.8s linear`, zero Material dash bounce) with optional `progress` (`0–100`) and `decorative` props. Never import raw `LoaderCircle`/`Loader2` from `@lucide/vue`.
  - **`RefreshCw` on explicit Refresh/Sync triggers:** Only buttons whose resting icon is `RefreshCw` spin `RefreshCw` in place while fetching; all other pending states use `UiSpinner`.
  - **`UiActivityMark.vue` + `UiShimmerText.vue`:** Reserved for ongoing AI reasoning/writing, live tool activity, active background task indicators, and startup states.
  - **`UiSkeleton.vue` + `UiProgress.vue`:** Use `UiSkeleton` (never `animate-pulse`) on `bg-surface-skeleton` with the shared diagonal sheen (`knovum-sheen-sweep`) for structural placeholders, and `UiProgress` for determinate or indeterminate linear tracks (`value: null` renders the tapered beam).
  - **`useDelayedLoading`:** Use `src/shared/ui/use-delayed-loading.ts` (default `150ms` threshold) so fast local desktop reads never flash a loading indicator.
- **Iconography (`@lucide/vue` + `src/shared/ui/icons/`):** Use canonical Lucide v1 icon names (`CircleAlert`, `TriangleAlert`, `CircleCheck`, `Ellipsis`, `EllipsisVertical`, `Grid2x2`, `Layers`, `Replace`, `Globe`, `Link2`, `Unlink2`, `LockKeyhole`, `UserRound`, `Film`, `Clock3`, `Code2`, `MessageCircle`, `Download`, `Blocks`, `Cpu`) rather than legacy aliases or redundant custom SVGs. Keep shared bespoke domain marks on Lucide's `24×24` monochrome hairline grid inside `src/shared/ui/icons/` (default `strokeWidth: 1.6`). Limit explicit icon `stroke-width` values to 4 optical tiers: `1.5` (display/empty states `20px+`), `1.6` (standard UI `14px–18px`), `1.75` (compact/micro `10px–12px`), and `2` (bold checkmarks/emphasis).

## Do's and Don'ts

- **Do** validate every edit with `node scripts/checks/frontend-audit.mjs --changed` and `designmd lint DESIGN.md`.
- **Do** use `src/shared/ui/use-pointer-drag.ts` for pointer-based drag gestures instead of HTML5 drag-and-drop.
- **Do** style one-time reminders after a successful action with calm amber (`bg-surface-warning-subtle`) rather than red danger styling.
- **Don't** invent non-existent Tailwind tokens (`bg-surface-subtle`, `text-fg-muted`, `rounded-control`, `--knovum-control-height`).
- **Don't** add permanent disabled Save buttons next to inline settings inputs—commit on Enter/blur or reveal Save only when dirty.
- **Don't** stack multiple tall empty-state boxes on one screen; use compact empty states (`py-9 px-6`) with direct CTA buttons or `reka-ui`'s `TabsList` views.
