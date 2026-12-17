import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import { computed } from "vue";

import { i18n } from "../../../../foundation/i18n/instance";
import { highlightedSnippet, sanitizeSearchText } from "../highlighted-snippet";
import SpaceSearchPreview from "../presentation/SpaceSearchPreview.vue";
import { searchMatchKey, type ContentSearchMatch } from "../search-match";
import { resolveSearchNodePreview, type SearchSpaceSnapshot } from "../search-preview-context";
import { useSearchPreview } from "../use-search-preview";

function makeHit(chunkId: string, nodeId: string, page: number): ContentSearchMatch {
  return {
    kind: "content",
    matchOrigin: "lexical",
    chunkId,
    nodeId,
    nodeKind: "file",
    nodeTitle: `Spec-${nodeId}.pdf`,
    chunkKind: "page",
    sourceRevision: "rev-1",
    locator: { sourceRevision: "rev-1", location: { kind: "pdf", page } },
    snippet: `Match ‹${chunkId}›`,
    text: `Match ${chunkId}`,
    score: 1,
    spaceId: "space-id",
    spaceTitle: "Space",
  };
}

describe("useSearchPreview & snippet sanitization", () => {
  it("aligns activePreviewHitIndex with the highlighted sibling row and steps cyclically", () => {
    const hit1 = makeHit("chunk-1", "pdf-1", 1);
    const hit2 = makeHit("chunk-2", "pdf-1", 4);
    const hit3 = makeHit("chunk-3", "pdf-1", 9);
    const emptySnapshot: SearchSpaceSnapshot = {
      nodeById: new Map(),
      thumbnailByNodeId: new Map(),
      relationCountByNodeId: new Map(),
      structure: [],
    };
    const preview = useSearchPreview({
      hasQuery: computed(() => true),
      visibleMatches: computed(() => [hit1, hit2, hit3]),
      defaultNodes: computed(() => []),
      activeSnapshot: computed(() => emptySnapshot),
      resolveSnapshot: () => emptySnapshot,
    });

    preview.highlightTarget(searchMatchKey(hit2));
    expect(preview.activePreviewHitIndex.value).toBe(1);
    expect(preview.highlightedPreview.value?.match).toEqual(hit2);

    preview.stepPreviewHit(1);
    expect(preview.activePreviewHitIndex.value).toBe(2);
    expect(preview.highlightedPreview.value?.match).toEqual(hit3);

    preview.stepPreviewHit(1);
    expect(preview.activePreviewHitIndex.value).toBe(0);
    expect(preview.highlightedPreview.value?.match).toEqual(hit1);
  });

  it("strips markdown syntax, asset URLs, and internal citation anchors while keeping highlight spans", () => {
    const raw =
      "## 二、云朵棉花糖 ![月亮小船](asset://localhost/%2FUsers%2Fzand%2Fimg.png) | 段落 | 怎么读 | | --- | --- | ‹船›刚离开 [C27][C28]. Keep `[C3]` literal.";
    expect(sanitizeSearchText(raw)).toBe(
      "二、云朵棉花糖 月亮小船 · 段落 · 怎么读 · ‹船›刚离开. Keep `[C3]` literal.",
    );
    expect(highlightedSnippet(raw).some((part) => part.match && part.text === "船")).toBe(true);
  });

  it("renders up to 8 clickable tags with overflow indicator and emits searchTag on click", async () => {
    const tags = Array.from({ length: 10 }, (_, index) => `tag-${index + 1}`);
    const nodePreview = resolveSearchNodePreview(
      {
        id: "note-1",
        type: "note",
        initialPosition: { x: 0, y: 0 },
        data: {
          kind: "note",
          title: "Tagged Note",
          plainText: "Body",
          tiptapContent: { type: "doc", content: [] },
          tags,
        },
      },
      0,
    );
    expect(nodePreview?.tags).toEqual(tags);

    const hit = makeHit("chunk-tag", "note-1", 1);
    const mounted = mount(SpaceSearchPreview, {
      props: {
        preview: { match: hit, siblingHits: [hit], nodePreview, structurePreview: null },
        defaultNode: null,
        activeHitIndex: 0,
      },
      global: { plugins: [i18n] },
    });

    const renderedTags = mounted.findAll("[data-testid='search-preview-tag']");
    expect(renderedTags).toHaveLength(8);
    expect(mounted.get("[data-testid='search-preview-tags-overflow']").text()).toBe("+2");

    await renderedTags[0]!.trigger("click");
    expect(mounted.emitted("searchTag")).toEqual([["tag-1"]]);
  });
});
