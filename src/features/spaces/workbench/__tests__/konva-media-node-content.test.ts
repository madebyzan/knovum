import { shallowMount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { describe, expect, it } from "vitest";

import { i18n } from "../../../../foundation/i18n/instance";
import { PREVIEW_POLICY_BY_LEVEL } from "../../canvas/core/preview-policy";
import type { SpaceAudioPayload, SpaceVideoPayload } from "../../model/nodes/node-payload";
import SpaceCanvasNodeBody from "../presentation/nodes/SpaceCanvasNodeBody.vue";
import SpaceCanvasNodeContent from "../presentation/nodes/SpaceCanvasNodeContent.vue";

const profiles = {
  standard: PREVIEW_POLICY_BY_LEVEL.standard,
  full: PREVIEW_POLICY_BY_LEVEL.full,
} as const;

describe("Konva media node content", () => {
  it("presents audio transport instead of repeating its title as body text", () => {
    const data: SpaceAudioPayload = {
      kind: "audio",
      title: "Daily reminder",
      assetPath: "/spaces/reminder.mp3",
      fileName: "reminder.mp3",
    };
    const wrapper = shallowMount(SpaceCanvasNodeBody, {
      props: {
        id: "audio",
        data,
        presentationContext: { viewport: profiles.standard, mode: "preview" },
        interactive: false,
        frameRotation: 0,
      },
      global: {
        plugins: [createPinia(), i18n],
        stubs: {
          SpaceCanvasMedia: {
            name: "SpaceCanvasMedia",
            props: ["interactive"],
            template: '<div data-testid="audio-transport" />',
          },
        },
      },
    });

    expect(wrapper.find('[data-testid="audio-transport"]').exists()).toBe(true);
    expect(wrapper.findComponent({ name: "SpaceCanvasMedia" }).props("interactive")).toBe(false);
    expect(wrapper.text()).not.toContain(data.title);
  });

  it("uses the product media player for an interactive full-detail video", () => {
    const data: SpaceVideoPayload = {
      kind: "video",
      title: "Interview",
      assetPath: "/spaces/interview.mp4",
      fileName: "interview.mp4",
    };
    const wrapper = shallowMount(SpaceCanvasNodeBody, {
      props: {
        id: "video",
        data,
        presentationContext: { viewport: profiles.full, mode: "interactive" },
        interactive: true,
        frameRotation: 0,
      },
      global: {
        plugins: [createPinia(), i18n],
        stubs: { SpaceCanvasMedia: { template: '<div data-testid="media-player" />' } },
      },
    });
    expect(wrapper.find('[data-testid="media-player"]').exists()).toBe(true);
  });

  it("keeps viewport density stable while explicit activation reveals interactive content", async () => {
    const data: SpaceVideoPayload = {
      kind: "video",
      title: "Interview",
      assetPath: "/spaces/interview.mp4",
      fileName: "interview.mp4",
    };
    const wrapper = shallowMount(SpaceCanvasNodeContent, {
      global: { plugins: [createPinia(), i18n] },
      props: {
        layout: {
          nodeId: "video",
          frame: { x: 0, y: 0, width: 420, height: 368, rotation: 0 },
          sizingMode: "frame",
          zIndex: 0,
        },
        node: { id: "video", type: "video", data, initialPosition: { x: 0, y: 0 } },
        previewPolicy: profiles.standard,
        interactive: false,
        selected: true,
        persist: async () => {},
        fitContentHeight() {},
      },
    });
    const body = wrapper.findComponent({ name: "SpaceCanvasNodeBody" });
    expect(body.props("presentationContext")).toEqual({
      viewport: profiles.standard,
      mode: "preview",
    });
    await wrapper.setProps({ interactive: true });
    expect(body.props("presentationContext")).toEqual({
      viewport: profiles.standard,
      mode: "interactive",
    });
  });
});
