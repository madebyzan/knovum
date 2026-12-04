import { describe, expect, it } from "vitest";

import { knowledgeLocationLabel } from "../model/knowledge/location-label";
import type { KnowledgeLocator } from "../model/knowledge/schema/chunk";
import { highlightedSnippet } from "../search/highlighted-snippet";

function locator(location: KnowledgeLocator["location"], sourceRevision = "sha256:source"): KnowledgeLocator {
  return { sourceRevision, location, quote: { exact: "evidence" } };
}

describe("Space knowledge locations", () => {
  it("formats precise source positions", () => {
    expect(knowledgeLocationLabel(locator({ kind: "media", startMs: 83_000, endMs: 90_000 }))).toContain(
      "1:23",
    );
    expect(knowledgeLocationLabel(locator({ kind: "pdf", page: 42 }))).toBe("PDF · p.42");
    expect(knowledgeLocationLabel(locator({ kind: "slides", slide: 17 }))).toBe("Slides · 17");
    expect(knowledgeLocationLabel(locator({ kind: "sheet", sheet: "Revenue", range: "D18:F24" }))).toBe(
      "Sheet · Revenue · D18:F24",
    );
  });

  it("preserves explicit FTS match segments for rendering", () => {
    expect(highlightedSnippet("before ‹match› after")).toEqual([
      { text: "before ", match: false },
      { text: "match", match: true },
      { text: " after", match: false },
    ]);
  });
});
