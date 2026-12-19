import { shallowMount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { expect, it, onTestFinished, vi } from "vitest";

import { i18n } from "../../../../../foundation/i18n/instance";
import { workspaceRightSidebarKey } from "../../../../../shared/contracts/workspace-right-sidebar";
import { openStoreSpaceTab } from "../../../__tests__/support/session-context";
import { createSpaceNotePayload } from "../../../model/tiptap-content";
import { registerCanvasEditor } from "../../../session/canvas/editor-session";
import { useSpaceStore } from "../../../session/space-store";
import SpaceCanvas from "../../../workbench/presentation/SpaceCanvas.vue";
import SpaceCanvasProductLayer from "../../../workbench/presentation/SpaceCanvasProductLayer.vue";
import type { CanvasEditorPort } from "../../core/contracts/canvas-editor-port";
import { createSpaceNode } from "../../core/node";
import { useCanvasToolStore } from "../../host/canvas-tool-store";
import CanvasSurfaceHost from "../host/CanvasSurfaceHost.vue";

vi.mock("../../../enrichment/use-enrichment-job-observation", () => ({
  useEnrichmentJobObservation: () => {},
}));
vi.mock("../../../knowledge/use-source-updates", () => ({
  useSourceUpdateCounts: () => ({ value: new Map() }),
}));
vi.mock("../../../ingestion/files/presentation/use-space-canvas-imports", () => ({
  useSpaceCanvasImports: () => ({
    fileHover: { value: false },
    error: { value: undefined },
    fileHoverPosition: { value: undefined },
  }),
}));

it("treats a Section-only canvas as populated and suspends hidden canvas input", async () => {
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = useSpaceStore();
  openStoreSpaceTab(store, "inbox");
  onTestFinished(
    registerCanvasEditor({
      getViewport: () => ({ x: 0, y: 0, zoom: 1 }),
      getSelectionSnapshot: () => ({
        nodeIds: [],
        structureNodeIds: [],
        relationIds: [],
        nodePlacements: [],
      }),
    } as unknown as CanvasEditorPort),
  );
  const wrapper = shallowMount(SpaceCanvas, {
    props: { renderingEnabled: true },
    global: {
      plugins: [pinia, i18n],
      provide: { [workspaceRightSidebarKey as symbol]: { open: () => {} } },
    },
  });
  onTestFinished(() => wrapper.unmount());
  const host = wrapper.findComponent(CanvasSurfaceHost);
  const chrome = wrapper.findComponent(SpaceCanvasProductLayer);
  expect(host.props("navigationEnabled")).toBe(false);
  expect(chrome.props("empty")).toBe(true);
  await useCanvasToolStore().selectTool("section");
  await wrapper.vm.$nextTick();
  expect(chrome.props("empty")).toBe(false);
  useCanvasToolStore().resetTool();
  store.editSnapshot = {
    editRevision: 1,
    layouts: [],
    relationStyles: [],
    structure: [
      { id: "section", kind: "section", parentId: null, order: 0, locked: false, title: "Research" },
    ],
  };
  await wrapper.vm.$nextTick();
  expect(host.props("navigationEnabled")).toBe(true);
  expect(store.nodes).toEqual([]);
  expect(chrome.props("empty")).toBe(false);
  store.nodes = [
    { ...createSpaceNode(createSpaceNotePayload("Hidden"), { x: 10000, y: 10000 }, "hidden"), hidden: true },
  ];
  store.editSnapshot = {
    ...store.editSnapshot,
    structure: [
      { id: "content", kind: "content", nodeId: "hidden", parentId: null, order: 0, locked: false },
    ],
  };
  await wrapper.vm.$nextTick();
  expect(chrome.props("empty")).toBe(false);
  expect(host.props("navigationEnabled")).toBe(true);
  await wrapper.setProps({ renderingEnabled: false });
  expect(host.props("interactionEnabled")).toBe(false);
  expect(wrapper.attributes("inert")).toBeDefined();
  // A covered canvas stays laid out and mounted; it only suspends pointer events and painting.
  expect((wrapper.element as HTMLElement).style.display).toBe("");
  expect(wrapper.classes()).toContain("pointer-events-none");
  useCanvasToolStore().resetTool();
});
