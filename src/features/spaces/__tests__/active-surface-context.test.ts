import { describe, expect, it, vi } from "vitest";

import { buildEmptyConversationStarters } from "../conversations/conversation-empty-starters";
import {
  activeSurfaceContextNodeIds,
  getActiveDocumentInsertTarget,
  registerActiveDocumentInsertTarget,
  resolveActiveSurfaceContext,
} from "../session/active-surface-context";
import { spaceWorkbenchCapabilities } from "../session/space-surface";

describe("active surface context and workspace right sidebar scope boundaries", () => {
  it("keeps the Space-scoped right sidebar inside Space tabs and out of workspace-level directories", () => {
    expect(spaceWorkbenchCapabilities({ kind: "uninitialized" }).rightSidebar).toBe(false);
    expect(spaceWorkbenchCapabilities({ kind: "canvas" }).rightSidebar).toBe(true);
    expect(spaceWorkbenchCapabilities({ kind: "document", nodeId: "doc-1" }).rightSidebar).toBe(true);
    expect(spaceWorkbenchCapabilities({ kind: "publish", nodeIds: ["doc-1"] }).rightSidebar).toBe(true);
    expect(spaceWorkbenchCapabilities({ kind: "library" }).rightSidebar).toBe(false);
    expect(spaceWorkbenchCapabilities({ kind: "publishing" }).rightSidebar).toBe(false);
  });

  it("derives focused node context from the active surface without leaking background canvas selection", () => {
    const canvas = resolveActiveSurfaceContext({ kind: "canvas" }, "space-1", ["n1", "n2"]);
    expect(canvas).toEqual({ kind: "canvas", spaceId: "space-1", nodeIds: ["n1", "n2"] });
    expect(activeSurfaceContextNodeIds(canvas)).toEqual(["n1", "n2"]);

    const doc = resolveActiveSurfaceContext({ kind: "document", nodeId: "doc-9" }, "space-1", ["n1"]);
    expect(doc).toEqual({ kind: "document", spaceId: "space-1", nodeId: "doc-9" });
    expect(activeSurfaceContextNodeIds(doc)).toEqual(["doc-9"]);

    const publish = resolveActiveSurfaceContext(
      { kind: "publish", nodeIds: ["doc-9", "note-2"] },
      "space-1",
      ["n1"],
    );
    expect(publish).toEqual({ kind: "publish", spaceId: "space-1", nodeIds: ["doc-9", "note-2"] });
    expect(activeSurfaceContextNodeIds(publish)).toEqual(["doc-9", "note-2"]);

    const library = resolveActiveSurfaceContext({ kind: "library" }, "space-1", ["n1"]);
    expect(library).toEqual({ kind: "none" });
    expect(activeSurfaceContextNodeIds(library)).toEqual([]);
  });

  it("registers and cleans up the active document insert sink by node identity", () => {
    const insertMarkdown = vi.fn<(markdown: string) => boolean>(() => true);
    const unregister = registerActiveDocumentInsertTarget({
      nodeId: "doc-9",
      getTitle: () => "Spec",
      insertMarkdown,
    });

    expect(getActiveDocumentInsertTarget("doc-9")?.getTitle()).toBe("Spec");
    expect(getActiveDocumentInsertTarget("other")).toBeUndefined();
    expect(getActiveDocumentInsertTarget("doc-9")?.insertMarkdown("Hello")).toBe(true);
    expect(insertMarkdown).toHaveBeenCalledWith("Hello");

    unregister();
    expect(getActiveDocumentInsertTarget("doc-9")).toBeUndefined();
  });

  it("returns surface-appropriate starters for document editing and publishing instead of canvas prompts", () => {
    const docStarters = buildEmptyConversationStarters({
      sourceCount: 10,
      selectedTitles: ["Spec"],
      surfaceKind: "document",
    });
    expect(docStarters.map((s) => s.id)).toEqual(["doc-review", "doc-verify", "doc-summarize", "doc-expand"]);
    expect(docStarters.every((s) => s.attachSelection)).toBe(true);

    const publishStarters = buildEmptyConversationStarters({
      sourceCount: 10,
      selectedTitles: ["Spec"],
      surfaceKind: "publish",
    });
    expect(publishStarters.map((s) => s.id)).toEqual([
      "publish-hooks",
      "publish-fact-check",
      "publish-sharpen",
    ]);
    expect(publishStarters.every((s) => s.attachSelection)).toBe(true);
  });
});
