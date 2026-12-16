import { mount } from "@vue/test-utils";
import { expect, it } from "vitest";
import { h } from "vue";

import { createSpaceNotePayload } from "../../../model/tiptap-content";
import { createSpaceNode } from "../../core/node";
import { createCanvasDragChannel } from "../interaction/drag-translation";
import CanvasDomOverlay from "../rendering/CanvasDomOverlay.vue";
import { projectCanvasScene } from "../scene/scene-projection";
import { createCanvasCamera } from "../viewport/canvas-camera";

const scene = projectCanvasScene({
  nodes: [createSpaceNode(createSpaceNotePayload("note"), { x: 0, y: 0 }, "note")],
  relations: [],
  document: {
    version: 1,
    viewport: { x: 0, y: 0, zoom: 1 },
    nodes: [
      {
        nodeId: "note",
        frame: { x: 0, y: 0, width: 100, height: 80, rotation: 0 },
        sizingMode: "frame",
        zIndex: 0,
      },
    ],
  },
});

it("keeps the cards of a covered canvas mounted, so returning to it rebuilds nothing", async () => {
  const wrapper = mount(CanvasDomOverlay, {
    props: {
      spaceId: "space-a",
      camera: createCanvasCamera({ x: 0, y: 0, zoom: 1 }),
      scene,
      interactionEnabled: true,
      renderingEnabled: true,
      layoutPreviewByNodeId: new Map(),
      interactiveNodeId: undefined,
      visibleNodeIds: new Set(["note"]),
      focusNodeIds: new Set<string>(),
      selectedNodeIds: new Set<string>(),
      derivedOutputCountByNodeId: new Map(),
      sourceUpdateCountByNodeId: new Map(),
      zoom: 1,
    },
    slots: { default: ({ node }: { node: { id: string } }) => h("p", { "data-card": node.id }) },
  });
  const card = wrapper.get("[data-card='note']").element;

  await wrapper.setProps({ renderingEnabled: false, interactionEnabled: false });

  expect(wrapper.get("[data-card='note']").element).toBe(card);
  expect(wrapper.attributes("inert")).toBeDefined();
  wrapper.unmount();
});

it("replaces the world container element on spaceId switch to discard stale WebKit layers", async () => {
  const wrapper = mount(CanvasDomOverlay, {
    props: {
      spaceId: "space-a",
      camera: createCanvasCamera({ x: 0, y: 0, zoom: 1 }),
      scene,
      interactionEnabled: true,
      renderingEnabled: true,
      layoutPreviewByNodeId: new Map(),
      interactiveNodeId: undefined,
      visibleNodeIds: new Set(["note"]),
      focusNodeIds: new Set<string>(),
      selectedNodeIds: new Set<string>(),
      derivedOutputCountByNodeId: new Map(),
      sourceUpdateCountByNodeId: new Map(),
      zoom: 1,
    },
    slots: { default: ({ node }: { node: { id: string } }) => h("p", { "data-card": node.id }) },
  });
  const initialWorld = wrapper.element.firstElementChild;

  await wrapper.setProps({ spaceId: "space-b" });

  expect(wrapper.element.firstElementChild).not.toBe(initialWorld);
  wrapper.unmount();
});

it("dims unfocused cards while keeping focused and selected cards at full opacity", async () => {
  const wrapper = mount(CanvasDomOverlay, {
    props: {
      spaceId: "space-a",
      camera: createCanvasCamera({ x: 0, y: 0, zoom: 1 }),
      scene,
      interactionEnabled: true,
      renderingEnabled: true,
      layoutPreviewByNodeId: new Map(),
      interactiveNodeId: undefined,
      visibleNodeIds: new Set(["note"]),
      focusNodeIds: new Set(["other"]),
      selectedNodeIds: new Set<string>(),
      derivedOutputCountByNodeId: new Map(),
      sourceUpdateCountByNodeId: new Map(),
      zoom: 1,
    },
    slots: { default: ({ node }: { node: { id: string } }) => h("p", { "data-card": node.id }) },
  });
  const nodeEl = wrapper.get("[data-canvas-node-id='note']");
  expect(nodeEl.attributes("data-focus-dimmed")).toBeDefined();

  await wrapper.setProps({ focusNodeIds: new Set(["note"]) });
  expect(nodeEl.attributes("data-focus-dimmed")).toBeUndefined();

  await wrapper.setProps({ focusNodeIds: new Set(["other"]), selectedNodeIds: new Set(["note"]) });
  expect(nodeEl.attributes("data-focus-dimmed")).toBeUndefined();
  wrapper.unmount();
});

it("translates dragged DOM nodes imperatively without slot re-renders or style clobbering", async () => {
  const dragChannel = createCanvasDragChannel();
  let slotRenders = 0;
  const wrapper = mount(CanvasDomOverlay, {
    props: {
      spaceId: "space-a",
      camera: createCanvasCamera({ x: 0, y: 0, zoom: 1 }),
      scene,
      interactionEnabled: true,
      renderingEnabled: true,
      layoutPreviewByNodeId: new Map(),
      dragChannel,
      interactiveNodeId: undefined,
      visibleNodeIds: new Set(["note"]),
      focusNodeIds: new Set(["other"]),
      selectedNodeIds: new Set<string>(),
      derivedOutputCountByNodeId: new Map(),
      sourceUpdateCountByNodeId: new Map(),
      zoom: 1,
    },
    slots: {
      default: ({ node }: { node: { id: string } }) => {
        slotRenders += 1;
        return h("p", { "data-card": node.id });
      },
    },
  });
  const dragWrap = wrapper.get("[data-canvas-drag-node-id='note']").element as HTMLElement;
  const rendersBeforeDrag = slotRenders;
  const nodeIds = new Set(["note"]);
  const structureNodeIds = new Set(["s-note"]);

  dragChannel.update({ structureNodeIds, nodeIds, dx: 45, dy: -20 });
  dragChannel.update({ structureNodeIds, nodeIds, dx: 120, dy: 60 });

  expect(slotRenders).toBe(rendersBeforeDrag);
  expect(dragWrap.style.transform).toBe("translate3d(120px, 60px, 0)");
  expect(dragWrap.style.willChange).toBe("transform");

  // Reactive style patches on the inner card must never overwrite the outer drag transform.
  await wrapper.setProps({ selectedNodeIds: new Set(["note"]) });
  expect(dragWrap.style.transform).toBe("translate3d(120px, 60px, 0)");

  dragChannel.clear();
  expect(dragWrap.style.transform).toBe("");
  expect(dragWrap.style.willChange).toBe("");
  wrapper.unmount();
});
