import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia, type Pinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { shallowRef } from "vue";

import { i18n } from "../../../../../../foundation/i18n/instance";
import { useTaskStore } from "../../../../../../foundation/tasks/task-store";
import { canvasPreviewPolicy } from "../../../../canvas/core/preview-policy";
import SpaceCanvasProcessingState from "../../../../canvas/host/presentation/nodes/SpaceCanvasProcessingState.vue";
import SpaceCanvasWorkEffect from "../../../../canvas/host/presentation/nodes/SpaceCanvasWorkEffect.vue";
import { enrichmentProjectionKey } from "../../../../enrichment/enrichment-projection-key";
import SpaceCanvasImageWorkOverlay from "../../../../image-editing/presentation/canvas/SpaceCanvasImageWorkOverlay.vue";
import type { SpaceCanvasNode } from "../../../../model/nodes/canvas-node";
import type { SpaceFilePayload, SpaceImagePayload } from "../../../../model/nodes/node-payload";
import SpaceCanvasNodeContent from "../SpaceCanvasNodeContent.vue";

function imageData(overrides: Partial<SpaceImagePayload> = {}): SpaceImagePayload {
  return {
    kind: "image",
    title: "Sticker",
    assetPath: "/spaces/sticker.png",
    fileName: "sticker.png",
    sourceRevision: "rev-1",
    ...overrides,
  };
}

function fileNode(overrides: Partial<SpaceFilePayload>): SpaceCanvasNode<SpaceFilePayload> {
  return {
    id: "file-1",
    type: "file",
    initialPosition: { x: 0, y: 0 },
    data: {
      kind: "file",
      title: "总结",
      assetPath: "",
      fileName: "summary.pdf",
      processingState: "processing",
      ...overrides,
    },
  };
}

describe("canvas work and loading presentation", () => {
  let pinia: Pinia;

  beforeEach(() => {
    pinia = createPinia();
    setActivePinia(pinia);
  });

  it("uses quiet skeleton shimmer without a status pill while decoding or rasterizing an image", () => {
    const wrapper = mount(SpaceCanvasImageWorkOverlay, {
      props: { id: "img-1", data: imageData(), loadState: "loading", imageRect: undefined },
      global: { plugins: [pinia, i18n] },
    });

    const state = wrapper.findComponent(SpaceCanvasProcessingState);
    expect(state.exists()).toBe(true);
    expect(state.props("appearance")).toBe("loading");
    expect(state.findComponent(SpaceCanvasWorkEffect).props("placement")).toBe("skeleton");
    expect(state.text()).toBe("");
  });

  it("uses the luminous work field, frosted capsule, and real progress for active node processing", () => {
    const tasks = useTaskStore();
    tasks.tasks = [
      {
        id: "task-1",
        title: "Generating sticker",
        status: "running",
        startedAt: Date.now(),
        progress: 42,
        statusMessage: "Generating artwork",
        cancellable: true,
        subject: { kind: "node", id: "img-2", label: "Sticker" },
      },
    ];

    const wrapper = mount(SpaceCanvasImageWorkOverlay, {
      props: {
        id: "img-2",
        data: imageData({ sourceRevision: undefined, processingState: "processing" }),
        loadState: "idle",
        imageRect: undefined,
      },
      global: { plugins: [pinia, i18n] },
    });

    const state = wrapper.findComponent(SpaceCanvasProcessingState);
    expect(state.props("appearance")).toBe("work");
    expect(state.findComponent(SpaceCanvasWorkEffect).props("placement")).toBe("field");
    expect(state.text()).toContain("Generating artwork");
    expect(state.text()).toContain("42%");
  });

  it("hides the file card footer while generating and shows it once content is available", () => {
    const layout = {
      nodeId: "file-1",
      frame: { x: 0, y: 0, width: 320, height: 420, rotation: 0 },
      sizingMode: "frame" as const,
      zIndex: 1,
    };
    const previewPolicy = canvasPreviewPolicy(100, 1);

    const global = {
      plugins: [pinia, i18n],
      provide: { [enrichmentProjectionKey as symbol]: shallowRef([]) },
    };
    const pendingWrapper = mount(SpaceCanvasNodeContent, {
      props: {
        layout,
        node: fileNode({}),
        previewPolicy,
        interactive: false,
        persist: async () => {},
        fitContentHeight: () => {},
      },
      global,
    });
    expect(pendingWrapper.find("footer").exists()).toBe(false);
    expect(pendingWrapper.findComponent(SpaceCanvasProcessingState).exists()).toBe(true);

    const readyWrapper = mount(SpaceCanvasNodeContent, {
      props: {
        layout,
        node: fileNode({
          title: "Interview Summary",
          processingState: undefined,
          previewText: "Ready summary text",
        }),
        previewPolicy,
        interactive: false,
        persist: async () => {},
        fitContentHeight: () => {},
      },
      global,
    });
    expect(readyWrapper.find("footer").exists()).toBe(true);
    expect(readyWrapper.find("footer").text()).toContain("Interview Summary");
  });

  it("keeps the cancel button clickable on non-interactive processing nodes without marking article inert", async () => {
    const tasks = useTaskStore();
    const cancelSpy = vi.spyOn(tasks, "cancel").mockResolvedValue();
    tasks.tasks = [
      {
        id: "task-render-1",
        title: "Render video",
        status: "running",
        startedAt: Date.now(),
        progress: 68,
        statusMessage: "Rendering subtitles",
        cancellable: true,
        subject: { kind: "node", id: "file-1", label: "Clip" },
      },
    ];

    const wrapper = mount(SpaceCanvasNodeContent, {
      props: {
        layout: {
          nodeId: "file-1",
          frame: { x: 0, y: 0, width: 320, height: 210, rotation: 0 },
          sizingMode: "frame",
          zIndex: 1,
        },
        node: fileNode({}),
        previewPolicy: canvasPreviewPolicy(100, 1),
        interactive: false,
        persist: async () => {},
        fitContentHeight: () => {},
      },
      global: {
        plugins: [pinia, i18n],
        provide: { [enrichmentProjectionKey as symbol]: shallowRef([]) },
      },
    });

    expect(wrapper.find("article").attributes("inert")).toBeUndefined();
    const cancelButton = wrapper.find('button[aria-label="Cancel"], button[aria-label="取消"]');
    expect(cancelButton.exists()).toBe(true);
    expect(cancelButton.classes()).toContain("pointer-events-auto");

    await cancelButton.trigger("click");
    expect(cancelSpy).toHaveBeenCalledWith("task-render-1");
  });

  it("hides card header on markdown and code nodes while content work is processing", () => {
    const wrapper = mount(SpaceCanvasNodeContent, {
      props: {
        layout: {
          nodeId: "md-1",
          frame: { x: 0, y: 0, width: 320, height: 210, rotation: 0 },
          sizingMode: "frame",
          zIndex: 1,
        },
        node: {
          id: "md-1",
          type: "markdown",
          initialPosition: { x: 0, y: 0 },
          data: {
            kind: "markdown",
            title: "Translated Memo",
            text: "",
            derivationState: "pending",
          },
        },
        previewPolicy: canvasPreviewPolicy(100, 1),
        interactive: false,
        persist: async () => {},
        fitContentHeight: () => {},
      },
      global: {
        plugins: [pinia, i18n],
        provide: { [enrichmentProjectionKey as symbol]: shallowRef([]) },
      },
    });

    expect(wrapper.find("header").exists()).toBe(false);
    expect(wrapper.findComponent(SpaceCanvasProcessingState).exists()).toBe(true);
  });
});
