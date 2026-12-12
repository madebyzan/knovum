import { onKeyStroke } from "@vueuse/core";

import { isEditableTarget } from "../shared/dom/editable-target";

const BROWSER_HISTORY_KEYS = ["Backspace", "ArrowLeft", "ArrowRight"];

function isBrowserHistoryShortcut(event: KeyboardEvent): boolean {
  if (event.ctrlKey || event.metaKey) return false;
  if (event.key === "Backspace") return !event.altKey;
  return event.altKey && !event.shiftKey;
}

/**
 * The desktop window hosts a single application shell rather than a browsable document history.
 * Suppress unconsumed WebView history shortcuts (`Backspace`, `Shift+Backspace`, `Alt+ArrowLeft`,
 * `Alt+ArrowRight`) outside editable fields so pressing Backspace never navigates the WebView
 * back to a previous route.
 */
function preventBrowserHistoryNavigation(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.isComposing || isEditableTarget(event.target)) return;
  if (isBrowserHistoryShortcut(event)) event.preventDefault();
}

export function installNavigationPolicy(): () => void {
  return onKeyStroke(BROWSER_HISTORY_KEYS, preventBrowserHistoryNavigation, {
    target: document,
    dedupe: false,
  });
}
