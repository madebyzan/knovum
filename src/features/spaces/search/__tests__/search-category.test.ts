import { describe, expect, it } from "vitest";

import {
  classifySearchMatchCategory,
  countSearchCategories,
  filterSearchMatches,
} from "../search-category";

describe("search-category", () => {
  const sample = [
    { kind: "content" as const, nodeKind: "note" },
    { kind: "content" as const, nodeKind: "file" },
    { kind: "content" as const, nodeKind: "audio" },
    { kind: "content" as const, nodeKind: "image" },
    { kind: "content" as const, nodeKind: "website" },
    { kind: "structure" as const, nodeKind: "section" as const },
  ];

  it("classifies every supported node kind and structure match", () => {
    expect(sample.map((item) => classifySearchMatchCategory(item))).toEqual([
      "notes",
      "documents",
      "media",
      "images",
      "web",
      "structure",
    ]);
  });

  it("counts and filters matches by category", () => {
    const counts = countSearchCategories(sample);
    expect(counts.all).toBe(6);
    expect(counts.media).toBe(1);
    expect(counts.structure).toBe(1);

    expect(filterSearchMatches(sample, "all")).toHaveLength(6);
    expect(filterSearchMatches(sample, "images")).toEqual([{ kind: "content", nodeKind: "image" }]);
  });
});
