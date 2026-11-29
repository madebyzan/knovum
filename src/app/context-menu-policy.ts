import { useEventListener } from "@vueuse/core";

import { prefersSystemContextMenu } from "../foundation/dom/text-selection";

function preventBrowserMenu(event: MouseEvent): void {
  if (!prefersSystemContextMenu(event.target)) event.preventDefault();
}

export function installContextMenuPolicy(): (() => void) | undefined {
  if (import.meta.env.DEV) return;

  return useEventListener(document, "contextmenu", preventBrowserMenu, { capture: true });
}
