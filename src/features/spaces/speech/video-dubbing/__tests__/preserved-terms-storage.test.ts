import { afterEach, describe, expect, it } from "vitest";

import { readPreservedTerms, writePreservedTerms } from "../preserved-terms-storage";

describe("preserved-terms-storage", () => {
  afterEach(() => {
    localStorage.clear();
  });

  it("migrates legacy per-project keys into the bounded storage map", () => {
    localStorage.setItem("knovum:speech:terms:proj-1", "Knovum, Tauri");
    expect(readPreservedTerms("proj-1")).toBe("Knovum, Tauri");
    expect(localStorage.getItem("knovum:speech:terms:proj-1")).toBeNull();
    expect(JSON.parse(localStorage.getItem("knovum.speech.terms")!)).toEqual({
      "proj-1": "Knovum, Tauri",
    });
  });

  it("caps stored projects at 50 LRU entries and removes cleared entries", () => {
    for (let index = 1; index <= 55; index += 1) {
      writePreservedTerms(`proj-${index}`, `term-${index}`);
    }
    const stored = JSON.parse(localStorage.getItem("knovum.speech.terms")!) as Record<string, string>;
    expect(Object.keys(stored)).toHaveLength(50);
    expect(stored["proj-1"]).toBeUndefined();
    expect(stored["proj-55"]).toBe("term-55");

    writePreservedTerms("proj-55", "");
    expect(readPreservedTerms("proj-55")).toBe("");
  });
});
