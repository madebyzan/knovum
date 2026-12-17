import { afterEach, describe, expect, it } from "vitest";

import { formatKey, formatShortcutLabel, parseShortcut } from "../keyboard-shortcut-label";

afterEach(() => {
  delete document.documentElement.dataset.platform;
});

describe("keyboard shortcut label", () => {
  it("formats standard modifiers on macOS", () => {
    document.documentElement.dataset.platform = "macos";
    expect(formatKey("mod")).toBe("⌘");
    expect(formatKey("shift")).toBe("⇧");
    expect(formatKey("alt")).toBe("⌥");
    expect(formatKey("control")).toBe("⌃");
    expect(formatKey("escape")).toBe("Esc");
    expect(formatKey("enter")).toBe("↵");
    expect(formatKey("CommandOrControl")).toBe("⌘");
    expect(formatShortcutLabel("$mod+k")).toBe("⌘K");
    expect(formatShortcutLabel("CommandOrControl+Shift+Space")).toBe("⌘⇧Space");
  });

  it("formats standard modifiers on non-macOS platforms", () => {
    expect(formatKey("mod", "windows")).toBe("Ctrl");
    expect(formatKey("alt", "windows")).toBe("Alt");
    expect(formatShortcutLabel("$mod+k", "windows")).toBe("Ctrl+K");
  });

  it("parses multi-step shortcuts with connectors", () => {
    const groups = parseShortcut("$mod+k or $mod+p", "macos");
    expect(groups).toHaveLength(2);
    expect(groups[0]?.keys).toEqual(["⌘", "K"]);
    expect(groups[1]?.connector).toBe("or");
    expect(groups[1]?.keys).toEqual(["⌘", "P"]);
  });
});
