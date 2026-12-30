import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DesktopKeyValueStore } from "../../../../foundation/desktop/key-value-store";
import { deferred } from "../../../../shared/__tests__/support/deferred";

const mocks = vi.hoisted(() => ({
  loadDesktopStore: vi.fn<() => Promise<DesktopKeyValueStore>>(),
  invokeCommand: vi.fn<() => Promise<void>>(),
}));

vi.mock("../../../../foundation/desktop/key-value-store", () => ({
  loadDesktopStore: mocks.loadDesktopStore,
}));

vi.mock("../../../../foundation/ipc/invoke-command", () => ({
  invokeCommand: mocks.invokeCommand,
}));

vi.mock("../../../../foundation/i18n/instance", () => ({
  ensureLocaleLoaded: async () => {},
  i18n: { global: { locale: { value: "en" } } },
  systemLocale: () => "en",
}));

import { usePreferencesStore } from "../../../../foundation/preferences/preferences-store";
import { saveObjectStorageSettings } from "../store/object-storage-settings";

describe("shared settings.json serialization", () => {
  const backing = new Map<string, unknown>();
  const events: string[] = [];

  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    backing.clear();
    events.length = 0;
    mocks.invokeCommand.mockResolvedValue(undefined);
  });

  it("serializes concurrent preferences and object-storage writes without dropping fields", async () => {
    const firstSaveGate = deferred<void>();
    let saveCount = 0;

    const store: DesktopKeyValueStore = {
      async get<T>(key: string) {
        return backing.get(key) as T | undefined;
      },
      async set(key: string, value: unknown) {
        events.push(`set:${key}`);
        backing.set(key, value);
      },
      async delete(key: string) {
        return backing.delete(key);
      },
      async save() {
        saveCount += 1;
        events.push(`save:start:${saveCount}`);
        if (saveCount === 1) await firstSaveGate.promise;
        events.push(`save:end:${saveCount}`);
      },
    };
    mocks.loadDesktopStore.mockResolvedValue(store);

    const preferences = usePreferencesStore();
    await preferences.load();

    const prefWrite = preferences.setDensity("compact");
    const storageWrite = saveObjectStorageSettings({
      endpoint: "https://s3.example.com",
      region: "us-east-1",
      bucket: "knovum-assets",
      publicBaseUrl: null,
    });

    await vi.waitFor(() => expect(events).toContain("save:start:1"));
    const setsBeforeFirstSaveCompletes = events.filter((entry) => entry.startsWith("set:"));
    expect(setsBeforeFirstSaveCompletes).toHaveLength(1);

    firstSaveGate.resolve();
    await Promise.all([prefWrite, storageWrite]);

    expect(events.indexOf("save:end:1")).toBeLessThan(events.indexOf("save:start:2"));
    expect(events.filter((entry) => entry.startsWith("set:")).toSorted()).toEqual([
      "set:preferences",
      "set:storage.objectStorage",
    ]);
    expect(events[2]).toBe("save:end:1");
    expect(events[3]).toMatch(/^set:/u);
    expect(backing.has("preferences")).toBe(true);
    expect(backing.has("storage.objectStorage")).toBe(true);
  });
});
