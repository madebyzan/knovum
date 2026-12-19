import { afterEach, describe, expect, it, vi } from "vitest";

import { readStorageItem, removeStorageItem, writeStorageItem } from "../local-storage";

describe("local-storage facade", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("reads, writes, and removes values cleanly when storage is available", () => {
    expect(readStorageItem("knovum.test.missing")).toBeNull();
    expect(writeStorageItem("knovum.test.key", "hello")).toBe(true);
    expect(readStorageItem("knovum.test.key")).toBe("hello");
    removeStorageItem("knovum.test.key");
    expect(readStorageItem("knovum.test.key")).toBeNull();
  });

  it("swallows WebView Storage exceptions without throwing", () => {
    const getSpy = vi.fn<() => string | null>(() => {
      throw new DOMException("Access denied", "SecurityError");
    });
    const setSpy = vi.fn<() => void>(() => {
      throw new DOMException("Quota exceeded", "QuotaExceededError");
    });
    const removeSpy = vi.fn<() => void>(() => {
      throw new DOMException("Access denied", "SecurityError");
    });
    vi.stubGlobal("localStorage", { getItem: getSpy, setItem: setSpy, removeItem: removeSpy });

    expect(readStorageItem("knovum.test.key")).toBeNull();
    expect(writeStorageItem("knovum.test.key", "payload")).toBe(false);
    expect(() => removeStorageItem("knovum.test.key")).not.toThrow();

    expect(getSpy).toHaveBeenCalledTimes(1);
    expect(setSpy).toHaveBeenCalledTimes(1);
    expect(removeSpy).toHaveBeenCalledTimes(1);
  });
});
