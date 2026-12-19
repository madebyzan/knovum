import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { GlobalShortcutStatus } from "../../../shared/contracts/generated/core/GlobalShortcutStatus";
import { useShortcutsStore } from "../shortcut-store";

const mockStore = vi.hoisted(() => ({
  get: vi.fn<(key: string) => Promise<unknown>>(),
  set: vi.fn<(key: string, val: unknown) => Promise<void>>(),
  save: vi.fn<() => Promise<void>>(),
  stored: undefined as unknown,
}));

const mockInvoke = vi.hoisted(() => vi.fn<(cmd: string, args?: unknown) => Promise<unknown>>());

vi.mock("../../desktop/key-value-store", () => ({
  createDesktopStore: () =>
    new (class {
      get = mockStore.get;
      set = mockStore.set;
      save = mockStore.save;
    })(),
}));

vi.mock("../../ipc/invoke-command", () => ({
  invokeCommand: mockInvoke,
}));

describe("useShortcutsStore", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.resetAllMocks();
    mockStore.stored = undefined;
    mockStore.get.mockImplementation(async () => mockStore.stored);
    mockStore.set.mockImplementation(async (_key, val) => {
      mockStore.stored = val;
    });
    mockStore.save.mockResolvedValue(undefined);
    mockInvoke.mockImplementation(async (cmd, args) => {
      if (cmd === "plugin:desktop|list_global_shortcuts") {
        return [
          {
            action: "dictation",
            shortcut: "CommandOrControl+Shift+Space",
            registered: true,
            error: null,
          },
          {
            action: "quick-capture",
            shortcut: "CommandOrControl+Shift+K",
            registered: true,
            error: null,
          },
        ] satisfies GlobalShortcutStatus[];
      }
      const payload = (args ?? {}) as { action?: GlobalShortcutStatus["action"]; shortcut?: string };
      return {
        action: payload.action ?? "dictation",
        shortcut: payload.shortcut ?? "CommandOrControl+Shift+Space",
        registered: true,
        error: null,
      } satisfies GlobalShortcutStatus;
    });
  });

  it("loads stored custom shortcuts", async () => {
    mockStore.stored = {
      schemaVersion: 1,
      value: {
        custom: {
          "shell.commandPalette": "$mod+P",
        },
      },
    };
    const store = useShortcutsStore();
    await store.load();

    expect(store.customShortcuts["shell.commandPalette"]).toBe("$mod+P");
    expect(store.getEffectiveShortcut("shell.commandPalette", "$mod+K")).toBe("$mod+P");
    expect(store.isCustomized("shell.commandPalette")).toBe(true);
  });

  it("synchronizes custom global shortcuts to backend on load", async () => {
    mockStore.stored = {
      schemaVersion: 1,
      value: {
        custom: {
          dictation: "Control+Shift+Space",
          "quick-capture": "$mod+Shift+J",
        },
      },
    };
    const store = useShortcutsStore();
    await store.load();

    expect(store.customShortcuts["dictation"]).toBe("Control+Shift+Space");
    expect(mockInvoke).toHaveBeenCalledWith("plugin:desktop|set_global_shortcut", {
      action: "dictation",
      shortcut: "Control+Shift+Space",
    });
    expect(mockInvoke).toHaveBeenCalledWith("plugin:desktop|set_global_shortcut", {
      action: "quick-capture",
      shortcut: "CommandOrControl+Shift+J",
    });
  });

  it("sets and persists a custom shortcut", async () => {
    const store = useShortcutsStore();
    await store.load();
    await store.setCustomShortcut("shell.commandPalette", "$mod+P");

    expect(store.customShortcuts["shell.commandPalette"]).toBe("$mod+P");
    expect(mockStore.set).toHaveBeenCalled();
  });

  it("resets a custom shortcut", async () => {
    const store = useShortcutsStore();
    await store.load();
    await store.setCustomShortcut("shell.commandPalette", "$mod+P");
    expect(store.isCustomized("shell.commandPalette")).toBe(true);

    await store.resetCustomShortcut("shell.commandPalette");
    expect(store.isCustomized("shell.commandPalette")).toBe(false);
    expect(store.getEffectiveShortcut("shell.commandPalette", "$mod+K")).toBe("$mod+K");
  });

  it("does not persist a global shortcut when registration fails", async () => {
    const store = useShortcutsStore();
    await store.load();
    mockInvoke.mockResolvedValueOnce({
      action: "quick-capture",
      shortcut: "CommandOrControl+Shift+L",
      registered: false,
      error: "Shortcut is already assigned",
    } satisfies GlobalShortcutStatus);

    const status = await store.setGlobalShortcut("quick-capture", "$mod+Shift+L");
    expect(status.registered).toBe(false);
    expect(store.isCustomized("quick-capture")).toBe(false);
    expect(mockStore.set).not.toHaveBeenCalled();
  });

  it("resets all custom shortcuts including global actions", async () => {
    const store = useShortcutsStore();
    await store.load();
    await store.setCustomShortcut("cmd1", "$mod+1");
    await store.setGlobalShortcut("quick-capture", "$mod+Shift+J");

    await store.resetAll();
    expect(store.isCustomized("cmd1")).toBe(false);
    expect(store.isCustomized("quick-capture")).toBe(false);
    expect(mockInvoke).toHaveBeenCalledWith("plugin:desktop|reset_global_shortcut", {
      action: "quick-capture",
    });
  });
});
