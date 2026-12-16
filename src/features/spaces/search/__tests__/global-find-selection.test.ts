import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { computed, ref, shallowRef } from "vue";

import { i18n } from "../../../../foundation/i18n/instance";
import SpaceGlobalFind from "../presentation/SpaceGlobalFind.vue";
import type { SearchCategory } from "../search-category";
import type { KnowledgeSearchItem, SearchScope, UnifiedSearchMatch } from "../search-match";
import type { SearchPreviewTarget } from "../search-preview-context";
import type { SemanticEngineStatus } from "../use-semantic-search";

const state = vi.hoisted(() => ({
  selectMatch: vi.fn<(match: UnifiedSearchMatch | undefined) => void>(),
  toggleScope: vi.fn<() => void>(),
  enableSemantic: vi.fn<() => void>(),
  stepPreviewHit: vi.fn<(delta: -1 | 1) => void>(),
  retry: vi.fn<() => void>(),
  holdingEmptyForSemantic: false,
  showEmptyState: false,
  semanticPending: false,
  semanticStatus: "ready" as SemanticEngineStatus,
  directMatches: [] as UnifiedSearchMatch[],
  semanticMatches: [] as KnowledgeSearchItem[],
  highlightedPreview: null as SearchPreviewTarget | null,
}));

vi.mock("@tauri-apps/plugin-os", () => ({ platform: () => "macos" }));

vi.mock("../use-unified-search", () => ({
  useUnifiedSearch: () => {
    const query = ref("Section");
    const scope = shallowRef<SearchScope>("global");
    const category = shallowRef<SearchCategory>("all");
    return {
      scope,
      canToggleScope: computed(() => true),
      setScope: (next: SearchScope) => {
        scope.value = next;
      },
      toggleScope: state.toggleScope,
      query,
      trimmed: computed(() => query.value.trim()),
      category,
      categoryCounts: computed(() => ({
        all: state.directMatches.length + state.semanticMatches.length,
        notes: 0,
        documents: 0,
        media: 0,
        images: 0,
        web: 0,
        structure: state.directMatches.length,
      })),
      semanticSearch: {
        active: computed(() => state.semanticStatus === "ready"),
        available: computed(() => state.semanticStatus !== "unavailable"),
        preferred: computed(() => state.semanticStatus !== "disabled"),
        status: computed(() => state.semanticStatus),
        preparing: shallowRef(false),
        indexing: shallowRef(false),
        enable: state.enableSemantic,
        setPreferred: vi.fn<() => Promise<void>>(),
      },
      directMatches: computed(() => state.directMatches),
      semanticMatches: computed(() => state.semanticMatches),
      defaultNodes: computed(() => []),
      resolveThumbnail: () => undefined,
      lexicalPending: computed(() => false),
      semanticPending: computed(() => state.semanticPending),
      lexicalFailed: computed(() => false),
      semanticFailed: computed(() => false),
      holdingEmptyForSemantic: computed(() => state.holdingEmptyForSemantic),
      showEmptyState: computed(() => state.showEmptyState),
      highlightedKey: shallowRef<string | null>(null),
      highlightedPreview: computed(() => state.highlightedPreview),
      highlightedDefaultNode: computed(() => null),
      activePreviewHitIndex: shallowRef(0),
      highlightMatchByKey: vi.fn<(key: string | null) => void>(),
      stepPreviewHit: state.stepPreviewHit,
      selectMatch: state.selectMatch,
      selectDefaultNode: vi.fn<(nodeId: string) => void>(),
      retry: state.retry,
    };
  },
}));

let wrapper: ReturnType<typeof mount> | undefined;

const sampleStructureMatch: UnifiedSearchMatch = {
  kind: "structure",
  structureNodeId: "section-id",
  nodeKind: "section",
  title: "Section",
  spaceId: "space-id",
  spaceTitle: "Space",
};

function mountGlobalFind() {
  wrapper = mount(SpaceGlobalFind, {
    props: { open: true },
    attachTo: document.body,
    global: { plugins: [i18n], stubs: { DialogPortal: { template: "<slot />" } } },
  });
  return wrapper;
}

afterEach(() => {
  wrapper?.unmount();
  document.body.replaceChildren();
  state.selectMatch.mockClear();
  state.toggleScope.mockClear();
  state.enableSemantic.mockClear();
  state.stepPreviewHit.mockClear();
  state.holdingEmptyForSemantic = false;
  state.showEmptyState = false;
  state.semanticPending = false;
  state.semanticStatus = "ready";
  state.directMatches = [];
  state.semanticMatches = [];
  state.highlightedPreview = null;
});

describe("SpaceGlobalFind", () => {
  it.each(["click", "keyboard"])("opens the matched node through %s selection", async (input) => {
    state.directMatches = [sampleStructureMatch];
    const mounted = mountGlobalFind();
    const option = mounted.get("[role='option']");
    if (input === "click") {
      await option.trigger("click");
    } else {
      const filter = mounted.get("[data-testid='search-query-input']");
      await filter.trigger("keydown", { key: "ArrowDown" });
      await filter.trigger("keydown", { key: "Enter" });
    }
    expect(state.selectMatch).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ spaceId: "space-id", structureNodeId: "section-id" }),
    );
  });

  it("toggles search scope on Tab and steps preview hits on Alt+Arrow inside the search input", async () => {
    state.directMatches = [sampleStructureMatch];
    const mounted = mountGlobalFind();
    const input = mounted.get("[data-testid='search-query-input']");
    await input.trigger("keydown", { key: "Tab" });
    await input.trigger("keydown", { key: "ArrowRight", altKey: true });
    expect(state.toggleScope).toHaveBeenCalledOnce();
    expect(state.stepPreviewHit).toHaveBeenCalledExactlyOnceWith(1);
  });

  it("clears the query via the clear button without losing interactivity", async () => {
    state.directMatches = [sampleStructureMatch];
    const mounted = mountGlobalFind();
    await mounted.get("[data-testid='search-clear-query']").trigger("click");
    expect((mounted.get("[data-testid='search-query-input']").element as HTMLInputElement).value).toBe("");
  });

  it("holds a calm semantic skeleton instead of flashing an empty state while semantic search is in flight", () => {
    state.holdingEmptyForSemantic = true;
    state.semanticPending = true;
    const mounted = mountGlobalFind();

    expect(mounted.find("[data-testid='search-semantic-loading-empty']").exists()).toBe(true);
    expect(mounted.find("[data-testid='search-empty-state']").exists()).toBe(false);
    expect(mounted.find("[data-testid='search-preview']").exists()).toBe(false);
  });

  it("omits the split preview panel when there is no previewable target", () => {
    state.showEmptyState = true;
    const mounted = mountGlobalFind();

    expect(mounted.find("[data-testid='search-preview']").exists()).toBe(false);
  });

  it("surfaces contextual enable-semantic triggers in status bar and empty state when unavailable", async () => {
    state.semanticStatus = "unavailable";
    state.showEmptyState = true;
    const mounted = mountGlobalFind();

    await mounted.get("[data-testid='search-empty-enable-semantic']").trigger("click");
    await mounted.get("[data-testid='search-footer-enable-semantic']").trigger("click");
    expect(state.enableSemantic).toHaveBeenCalledTimes(2);
  });

  it("renders multi-hit stepping controls in the preview for repeated hits in one document", async () => {
    const hitA: KnowledgeSearchItem = {
      kind: "content",
      matchOrigin: "lexical",
      chunkId: "chunk-1",
      nodeId: "pdf-1",
      nodeKind: "file",
      nodeTitle: "Spec.pdf",
      chunkKind: "page",
      sourceRevision: "rev-1",
      locator: { sourceRevision: "rev-1", location: { kind: "pdf", page: 2 } },
      snippet: "First ‹match›",
      text: "First match",
      score: 1,
      spaceId: "space-id",
      spaceTitle: "Space",
    };
    const hitB: KnowledgeSearchItem = {
      ...hitA,
      chunkId: "chunk-2",
      locator: { sourceRevision: "rev-1", location: { kind: "pdf", page: 7 } },
    };
    state.directMatches = [hitA, hitB];
    state.highlightedPreview = {
      match: hitA,
      siblingHits: [hitA, hitB],
      nodePreview: null,
      structurePreview: null,
    };

    const mounted = mountGlobalFind();
    expect(mounted.find("[data-testid='search-preview-hit-stepper']").exists()).toBe(true);
    await mounted.get("[data-testid='search-preview-next-hit']").trigger("click");
    expect(state.stepPreviewHit).toHaveBeenCalledExactlyOnceWith(1);
  });
});
