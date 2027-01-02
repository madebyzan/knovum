import { beforeEach, describe, expect, it, vi } from "vitest";

import { reloadExtensionIfUpdateReady, wasAutoReloadAttempted } from "../auto-update";

function installChromeMock(manifestVersion: string) {
  const storage = new Map<string, unknown>();
  const reload = vi.fn<() => void>();
  Object.defineProperty(globalThis, "chrome", {
    configurable: true,
    value: {
      runtime: {
        getManifest: () => ({ version: manifestVersion, version_name: manifestVersion }),
        reload,
      },
      storage: {
        local: {
          get: async (key: string) => ({ [key]: storage.get(key) }),
          set: async (items: Record<string, unknown>) => {
            for (const [k, v] of Object.entries(items)) storage.set(k, v);
          },
          remove: async (key: string) => {
            storage.delete(key);
          },
        },
      },
    },
  });
  return { storage, reload };
}

describe("companion extension silent auto-update", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("defers auto-reload while publish or metrics jobs are busy, then reloads once idle", async () => {
    const { reload } = installChromeMock("0.6.2");

    expect(await reloadExtensionIfUpdateReady("0.6.3", () => true)).toBe(false);
    expect(reload).not.toHaveBeenCalled();

    expect(await reloadExtensionIfUpdateReady("0.6.3", () => false)).toBe(true);
    expect(reload).toHaveBeenCalledOnce();
  });

  it("never loops if an unmanaged custom folder stays on the old version after reload", async () => {
    const { reload } = installChromeMock("0.6.2");

    expect(await reloadExtensionIfUpdateReady("0.6.3", () => false)).toBe(true);
    expect(reload).toHaveBeenCalledOnce();

    // Simulated restart where the extension is still 0.6.2: must NOT reload again.
    expect(await reloadExtensionIfUpdateReady("0.6.3", () => false)).toBe(false);
    expect(reload).toHaveBeenCalledOnce();
    expect(await wasAutoReloadAttempted("0.6.3")).toBe(true);
  });

  it("clears the attempt marker once running on the updated version", async () => {
    const { storage, reload } = installChromeMock("0.6.3");
    storage.set("knovumAutoReloadTarget", "0.6.3");

    expect(await reloadExtensionIfUpdateReady("0.6.3", () => false)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    expect(await wasAutoReloadAttempted("0.6.3")).toBe(false);
  });
});
