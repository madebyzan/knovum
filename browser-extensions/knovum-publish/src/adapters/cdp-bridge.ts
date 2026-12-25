export type AdapterCdpAction =
  | { kind: "insertText"; text: string }
  | { kind: "selectAllDelete" }
  | { kind: "paste" }
  | { kind: "pressKey"; key: "Enter" | "Tab" | "Escape" }
  | { kind: "clickPoint"; x: number; y: number };

declare global {
  var __knovumCdpCall: ((action: AdapterCdpAction) => Promise<boolean>) | undefined;
  var __knovumExtensionManagedLogin: boolean | undefined;
}

export function hasCdpBridge(): boolean {
  return typeof globalThis !== "undefined" && typeof globalThis.__knovumCdpCall === "function";
}

export async function invokeCdp(action: AdapterCdpAction): Promise<boolean> {
  if (!hasCdpBridge()) return false;
  try {
    return Boolean(await globalThis.__knovumCdpCall!(action));
  } catch {
    return false;
  }
}

export async function cdpClickElement(el: HTMLElement): Promise<boolean> {
  if (!hasCdpBridge()) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  return invokeCdp({
    kind: "clickPoint",
    x: Math.round(rect.left + rect.width / 2),
    y: Math.round(rect.top + rect.height / 2),
  });
}
