import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";

import { i18n } from "../../../../../../foundation/i18n/instance";
import { useTaskStore } from "../../../../../../foundation/tasks/task-store";
import type { SpaceImagePayload } from "../../../../model/nodes/node-payload";
import SpaceCanvasImageWorkOverlay from "../SpaceCanvasImageWorkOverlay.vue";
import SpaceCanvasProcessingState from "../SpaceCanvasProcessingState.vue";
import SpaceCanvasWorkEffect from "../SpaceCanvasWorkEffect.vue";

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

describe("canvas work and loading presentation", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("uses quiet skeleton shimmer without a status pill while decoding or rasterizing an image", () => {
    const wrapper = mount(SpaceCanvasImageWorkOverlay, {
      props: { id: "img-1", data: imageData(), loadState: "loading", imageRect: undefined },
      global: { plugins: [i18n] },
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
      global: { plugins: [i18n] },
    });

    const state = wrapper.findComponent(SpaceCanvasProcessingState);
    expect(state.props("appearance")).toBe("work");
    expect(state.findComponent(SpaceCanvasWorkEffect).props("placement")).toBe("field");
    expect(state.text()).toContain("Generating artwork");
    expect(state.text()).toContain("42%");
  });
});
