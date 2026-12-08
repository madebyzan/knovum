const INTERACTIVE_SELECTOR = [
  "button",
  "a",
  "[role='button']",
  "[role='menuitem']",
  "[role='option']",
  "[role='slider']",
  "[role='checkbox']",
  "[role='tab']",
  "[role='listbox']",
  "[data-bare-key-scope]",
].join(",");

const ESCAPE_OVERLAY_SELECTOR = [
  "[role='dialog']",
  "[role='alertdialog']",
  "[role='menu']",
  "[role='listbox']",
].join(",");

const ESCAPE_TARGET_SELECTOR = [
  ESCAPE_OVERLAY_SELECTOR,
  "[role='menuitem']",
  "[role='option']",
  "[aria-expanded='true']",
  "[data-bare-key-scope]",
].join(",");

/**
 * A focused control or embedded surface that gives its own meaning to bare key presses
 * (such as Backspace, Delete, Space, or navigation keys) so canvas shortcuts do not hijack them.
 */
export function isInteractiveTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(INTERACTIVE_SELECTOR) !== null;
}

/**
 * Whether Escape belongs to an open menu, dialog, listbox, expanded trigger, or scoped surface
 * rather than global canvas cancellation (plain closed buttons do not consume Escape).
 */
export function isEscapeConsumingTarget(target: EventTarget | null): boolean {
  if (target instanceof Element && target.closest(ESCAPE_TARGET_SELECTOR) !== null) return true;
  return typeof document !== "undefined" && document.querySelector(ESCAPE_OVERLAY_SELECTOR) !== null;
}
