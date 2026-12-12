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

const OVERLAY_SELECTOR = [
  "[role='dialog']",
  "[role='alertdialog']",
  "[role='menu']",
  "[role='listbox']",
].join(",");

const ESCAPE_TARGET_SELECTOR = [
  OVERLAY_SELECTOR,
  "[role='menuitem']",
  "[role='option']",
  "[aria-expanded='true']",
  "[data-bare-key-scope]",
].join(",");

const DELETE_TARGET_SELECTOR = [
  OVERLAY_SELECTOR,
  "[role='menuitem']",
  "[role='option']",
  "[data-bare-key-scope]",
].join(",");

function hasOpenOverlay(): boolean {
  return typeof document !== "undefined" && document.querySelector(OVERLAY_SELECTOR) !== null;
}

function isEscapeConsumedByTarget(target: EventTarget | null): boolean {
  if (target instanceof Element && target.closest(ESCAPE_TARGET_SELECTOR) !== null) return true;
  return hasOpenOverlay();
}

function isDeleteConsumedByTarget(target: EventTarget | null): boolean {
  if (target instanceof Element && target.closest(DELETE_TARGET_SELECTOR) !== null) return true;
  return hasOpenOverlay();
}

/**
 * A focused control or embedded surface that gives its own meaning to general bare key presses
 * (such as Space or navigation keys) so canvas shortcuts do not hijack them.
 */
export function isInteractiveTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(INTERACTIVE_SELECTOR) !== null;
}

/**
 * Whether a bare keybinding belongs to the focused target or an open overlay rather than a global
 * workspace command. Plain non-editable controls (buttons, tabs, treeitems) have no native
 * Backspace/Delete action, so delete keys only yield to overlays, menu/option items, and explicit
 * `[data-bare-key-scope]` surfaces.
 */
export function isBareKeyConsumedByTarget(keybinding: string, target: EventTarget | null): boolean {
  if (keybinding === "Escape") return isEscapeConsumedByTarget(target);
  if (keybinding === "Backspace" || keybinding === "Delete") return isDeleteConsumedByTarget(target);
  return isInteractiveTarget(target);
}
