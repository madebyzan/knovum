import { useEventListener } from "@vueuse/core";

import { BROWSER_ZOOM_STEP } from "./browser-toolbar-menu";

interface BrowserShortcutOptions {
  readonly isActive: () => boolean;
  readonly isFocusScoped: (target: EventTarget | null) => boolean;
  readonly hasTab: () => boolean;
  readonly currentZoom: () => number;
  readonly focusAddressBar: () => void;
  readonly openFindBar: () => void;
  readonly closeActiveTab?: () => void;
  readonly navigate: (action: "back" | "forward" | "reload") => void;
  readonly setZoom: (zoom: number) => void;
}

function resolveShortcutKey(event: KeyboardEvent, options: BrowserShortcutOptions): string | null {
  if (event.defaultPrevented || !options.isActive()) return null;
  if (!(event.metaKey || event.ctrlKey) || event.altKey) return null;
  if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return null;
  if (!options.isFocusScoped(event.target)) return null;
  const key = event.key.toLowerCase();
  return event.shiftKey && key !== "+" ? null : key;
}

export function useBrowserShortcuts(options: BrowserShortcutOptions): void {
  useEventListener(globalThis, "keydown", (event: KeyboardEvent) => {
    const key = resolveShortcutKey(event, options);
    if (!key) return;
    if (key === "l") {
      event.preventDefault();
      options.focusAddressBar();
      return;
    }
    if (key === "w" && options.closeActiveTab) {
      event.preventDefault();
      options.closeActiveTab();
      return;
    }
    if (!options.hasTab()) return;
    const zoom = options.currentZoom();
    const handlers: Readonly<Record<string, () => void>> = {
      f: options.openFindBar,
      r: () => options.navigate("reload"),
      "[": () => options.navigate("back"),
      "]": () => options.navigate("forward"),
      "=": () => options.setZoom(zoom + BROWSER_ZOOM_STEP),
      "+": () => options.setZoom(zoom + BROWSER_ZOOM_STEP),
      "-": () => options.setZoom(zoom - BROWSER_ZOOM_STEP),
      "0": () => options.setZoom(1),
    };
    const handler = handlers[key];
    if (!handler) return;
    event.preventDefault();
    handler();
  });
}
