import { describe, expect, it } from "vitest";

import type { SpaceNodePayload } from "../../model/nodes/node-payload";
import { resolveRelatedNodeExcerpt } from "../related-node-excerpt";

describe("resolveRelatedNodeExcerpt", () => {
  it("skips serialized JSON array snippets and falls back to readable document prose", () => {
    const payload = {
      kind: "markdown",
      title: "Emma Watson Interview",
      text: "# Emma Watson Interview\n\nShe discussed filming memories and early rehearsals.",
    } as SpaceNodePayload;

    expect(resolveRelatedNodeExcerpt(payload, '["i","hhh","iiii"]')).toBe(
      "She discussed filming memories and early rehearsals.",
    );
  });

  it("skips serialized JSON object snippets and returns undefined when no prose fallback exists", () => {
    const payload = {
      kind: "note",
      title: "Tags Only",
      plainText: "",
      tiptapContent: { type: "doc" },
    } as SpaceNodePayload;

    expect(resolveRelatedNodeExcerpt(payload, '{"tags":["a","b"]}')).toBeUndefined();
  });

  it("preserves normal prose snippets while deduplicating leading titles", () => {
    const payload = {
      kind: "markdown",
      title: "Design Spec",
      text: "Fallback body",
    } as SpaceNodePayload;

    expect(resolveRelatedNodeExcerpt(payload, "Design Spec: Clean typography and spatial hierarchy.")).toBe(
      "Clean typography and spatial hierarchy.",
    );
  });
});
