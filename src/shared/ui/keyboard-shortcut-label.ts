/**
 * Standard keyboard symbols aligned with Apple HIG, W3C, and Nuxt UI.
 */
const KBD_SYMBOLS = {
  command: "⌘",
  cmd: "⌘",
  option: "⌥",
  alt: "⌥",
  shift: "⇧",
  control: "⌃",
  ctrl: "⌃",
  win: "⊞",
  meta: "⌘",
  enter: "↵",
  return: "↵",
  backspace: "⌫",
  delete: "⌦",
  del: "⌦",
  escape: "Esc",
  esc: "Esc",
  tab: "⇥",
  capslock: "⇪",
  space: "Space",
  arrowup: "↑",
  up: "↑",
  arrowdown: "↓",
  down: "↓",
  arrowleft: "←",
  left: "←",
  arrowright: "→",
  right: "→",
  pageup: "⇞",
  pagedown: "⇟",
  home: "↖",
  end: "↘",
} as const;

const NON_MAC_LABEL_BY_TOKEN: Readonly<Record<string, string>> = {
  command: "Ctrl",
  cmd: "Ctrl",
  meta: "Ctrl",
  option: "Alt",
  alt: "Alt",
  control: "Ctrl",
  ctrl: "Ctrl",
  delete: "Del",
  del: "Del",
};

export interface KbdKeyGroup {
  connector?: string | undefined;
  keys: string[];
}

function isMacPlatform(platform?: string): boolean {
  const resolved = platform ?? globalThis.document?.documentElement.dataset.platform;
  return resolved === "macos";
}

export function formatKey(key: string, platform?: string): string {
  const normalized = key.trim().toLowerCase();
  const mac = isMacPlatform(platform);
  if (normalized === "mod" || normalized === "$mod" || normalized === "commandorcontrol") {
    return mac ? "⌘" : "Ctrl";
  }

  if (!mac && NON_MAC_LABEL_BY_TOKEN[normalized]) {
    return NON_MAC_LABEL_BY_TOKEN[normalized];
  }

  const symbol = KBD_SYMBOLS[normalized as keyof typeof KBD_SYMBOLS];
  if (symbol) {
    return symbol;
  }

  return key.length === 1 ? key.toUpperCase() : key;
}

export function parseShortcut(shortcut: string, platform?: string): KbdKeyGroup[] {
  if (!shortcut) return [];
  const segments = shortcut.split(/\s+(or|then)\s+/g);
  const groups: KbdKeyGroup[] = [];

  for (let i = 0; i < segments.length; i += 2) {
    const expr = segments[i]?.trim();
    if (!expr) continue;
    const connector = i > 0 ? segments[i - 1] : undefined;
    const keys = expr
      .replaceAll("$mod", "mod")
      .replaceAll(/commandorcontrol/gi, "mod")
      .split("+")
      .map((key) => formatKey(key, platform));
    groups.push({ connector, keys });
  }

  return groups;
}

export function formatShortcutLabel(shortcut: string, platform?: string): string {
  const groups = parseShortcut(shortcut, platform);
  if (!groups.length) return "";
  const separator = isMacPlatform(platform) ? "" : "+";
  return groups.map((g) => `${g.connector ? ` ${g.connector} ` : ""}${g.keys.join(separator)}`).join("");
}
