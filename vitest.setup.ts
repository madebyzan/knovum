import type * as TauriCore from "@tauri-apps/api/core";
import { vi } from "vitest";

vi.mock("@tauri-apps/plugin-log", () => ({
  error: vi.fn<() => Promise<void>>(async () => {}),
  warn: vi.fn<() => Promise<void>>(async () => {}),
  info: vi.fn<() => Promise<void>>(async () => {}),
}));

vi.mock("@tauri-apps/plugin-os", () => ({
  platform: () => "macos",
  arch: () => "arm64",
  locale: async () => "en",
}));

vi.mock("@tauri-apps/plugin-store", () => ({
  LazyStore: class {
    get = async () => undefined;
    set = async () => {};
    save = async () => {};
  },
  load: async () => ({
    get: async () => undefined,
    set: async () => {},
    save: async () => {},
  }),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: async () => null,
  save: async () => null,
}));

vi.mock("@tauri-apps/plugin-opener", () => ({
  openUrl: async () => {},
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    label: "main",
    theme: async () => "light",
    setTheme: async () => {},
    onThemeChanged: async () => () => {},
    onCloseRequested: async () => () => {},
    isFocused: async () => true,
    isVisible: async () => true,
    show: async () => {},
    setFocus: async () => {},
    close: async () => {},
    hide: async () => {},
    startDragging: async () => {},
  }),
}));

vi.mock("@tauri-apps/api/core", async (importOriginal) => {
  const actual = await importOriginal<typeof TauriCore>();
  return {
    ...actual,
    convertFileSrc: (filePath: string) => `asset://localhost/${filePath.replace(/^\/+/u, "")}`,
    Channel: class {
      onmessage: ((message: unknown) => void) | undefined;
    },
  };
});

if (typeof document !== "undefined" && !document.doctype) {
  document.insertBefore(document.implementation.createDocumentType("html", "", ""), document.documentElement);
}
