// @vitest-environment happy-dom

import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { i18n } from "../../../../foundation/i18n/instance";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { useSpaceStore } from "../../session/space-store";
import SpaceDocumentBacklinks from "../presentation/SpaceDocumentBacklinks.vue";

function markdownNode(id: string, title: string): SpaceCanvasNode {
  return {
    id,
    position: { x: 0, y: 0 },
    dimensions: { width: 240, height: 160 },
    data: {
      kind: "markdown",
      title,
      text: "See [[Target]] here.",
      summary: "",
      tags: [],
      properties: {},
      createdAt: 0,
      updatedAt: 0,
      knowledgeRevision: "rev-1",
    },
  } as unknown as SpaceCanvasNode;
}

describe("SpaceDocumentBacklinks", () => {
  let pinia: ReturnType<typeof createPinia>;

  beforeEach(() => {
    pinia = createPinia();
    setActivePinia(pinia);
  });

  it("renders nothing when there are no backlinks or unresolved mentions", () => {
    const wrapper = mount(SpaceDocumentBacklinks, {
      props: { backlinks: [], unresolvedBacklinks: [] },
      global: { plugins: [pinia, i18n] },
    });
    expect(wrapper.find('[data-testid="document-backlinks"]').exists()).toBe(false);
  });

  it("expands on toggle and opens the source document at the backlink snippet", async () => {
    const store = useSpaceStore();
    store.nodes = [markdownNode("source-1", "Architecture")];
    const openEditorAtSource = vi.spyOn(store, "openEditorAtSource").mockResolvedValue();

    const wrapper = mount(SpaceDocumentBacklinks, {
      props: {
        backlinks: [
          {
            sourceNodeId: "source-1",
            sourceTitle: "Architecture",
            sourceKind: "markdown",
            alias: "the spec",
            contextSnippet: "See the spec for details.",
            occurrenceIndex: 0,
          },
        ],
        unresolvedBacklinks: [
          {
            sourceNodeId: "source-1",
            sourceTitle: "Architecture",
            sourceKind: "markdown",
            alias: null,
            contextSnippet: "Draft mention of Target.",
            occurrenceIndex: 1,
          },
        ],
      },
      global: { plugins: [pinia, i18n] },
    });

    expect(wrapper.find('[data-testid="document-backlinks"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="document-backlink-item"]').exists()).toBe(false);

    await wrapper.get('[data-testid="document-backlinks-toggle"]').trigger("click");
    const items = wrapper.findAll('[data-testid="document-backlink-item"]');
    expect(items).toHaveLength(1);
    expect(wrapper.findAll('[data-testid="document-unresolved-backlink-item"]')).toHaveLength(1);

    await items[0]!.trigger("click");
    expect(openEditorAtSource).toHaveBeenCalledWith(
      expect.objectContaining({
        nodeId: "source-1",
        nodeTitle: "Architecture",
        locator: expect.objectContaining({
          quote: { exact: "See the spec for details." },
        }),
      }),
    );
  });
});
