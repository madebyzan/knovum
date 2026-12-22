import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { afterEach, describe, expect, it, vi } from "vitest";

import { i18n } from "../../../../../foundation/i18n/instance";
import { transcriptFixture } from "../../../__tests__/support/media-transcript-fixture";
import { createSpaceNode } from "../../../canvas/core/node";
import type { SpaceCanvasNode } from "../../../model/nodes/canvas-node";
import type { SpaceVideoPayload } from "../../../model/nodes/node-payload";
import SpaceTranscriptReadingSurface from "../SpaceTranscriptReadingSurface.vue";

const captureMocks = vi.hoisted(() => ({
  captureVideoFrameToCanvas: vi.fn<() => Promise<SpaceCanvasNode | undefined>>(),
}));

vi.mock("../../video-frame-capture", () => ({
  captureVideoFrameToCanvas: captureMocks.captureVideoFrameToCanvas,
}));

vi.mock("../../../../../foundation/desktop/asset-url", () => ({
  toDesktopAssetUrl: (path: string) => `asset://localhost${path}`,
}));

enableAutoUnmount(afterEach);

function videoNode(): SpaceCanvasNode<SpaceVideoPayload> {
  return createSpaceNode(
    {
      kind: "video",
      title: "Interview",
      fileName: "interview.mp4",
      assetPath: "/interview.mp4",
      sourceRevision: "rev-1",
      mediaKnowledge: {
        sourceRevision: "rev-1",
        schemaVersion: 1,
        transcript: transcriptFixture("rev-1", [
          { startMs: 0, endMs: 5_000, text: "Opening" },
          { startMs: 12_500, endMs: 16_000, text: "I auditioned when I was nine" },
        ]),
      },
    },
    { x: 0, y: 0 },
    "video-1",
  ) as SpaceCanvasNode<SpaceVideoPayload>;
}

describe("SpaceTranscriptReadingSurface media citation playback", () => {
  it("waits for video metadata on initial open, then seeks and plays in the reading area", async () => {
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    const wrapper = mount(SpaceTranscriptReadingSurface, {
      props: {
        node: videoNode(),
        locator: { sourceRevision: "rev-1", location: { kind: "media", startMs: 12_500, endMs: 16_000 } },
        locateNonce: 1,
        quote: "I auditioned when I was nine",
      },
      global: { plugins: [createPinia(), i18n], stubs: { SpaceNodeTranscriptionAction: true } },
    });

    const video = wrapper.get("video").element as HTMLVideoElement;
    Object.defineProperty(video, "duration", { configurable: true, value: 120 });
    Object.defineProperty(video, "readyState", { configurable: true, value: HTMLMediaElement.HAVE_METADATA });
    video.dispatchEvent(new Event("loadedmetadata"));
    await flushPromises();

    expect(video.currentTime).toBe(12.5);
    expect(playSpy).toHaveBeenCalledTimes(1);

    // Clicking the same citation again with a new nonce re-seeks and plays even after scrubbing away.
    video.currentTime = 40;
    await wrapper.setProps({ locateNonce: 2 });
    await flushPromises();

    expect(video.currentTime).toBe(12.5);
    expect(playSpy).toHaveBeenCalledTimes(2);
    playSpy.mockRestore();
  });

  it("renders transcript cues immediately in normal flow and resets scroll offset when switching media nodes", async () => {
    const longSegments = Array.from({ length: 40 }, (_, index) => ({
      startMs: index * 3_000,
      endMs: (index + 1) * 3_000,
      text: `Long segment ${index}`,
    }));
    const longNode = createSpaceNode(
      {
        kind: "video",
        title: "Long",
        fileName: "long.mp4",
        assetPath: "/long.mp4",
        sourceRevision: "rev-long",
        mediaKnowledge: {
          sourceRevision: "rev-long",
          schemaVersion: 1,
          transcript: transcriptFixture("rev-long", longSegments),
        },
      },
      { x: 0, y: 0 },
      "video-long",
    ) as SpaceCanvasNode<SpaceVideoPayload>;

    const wrapper = mount(SpaceTranscriptReadingSurface, {
      props: { node: longNode },
      global: { plugins: [createPinia(), i18n], stubs: { SpaceNodeTranscriptionAction: true } },
    });
    await flushPromises();

    // First cues render immediately on mount without requiring a scroll event or absolute transforms.
    expect(wrapper.text()).toContain("Long segment 0");
    const firstRow = wrapper.get("[data-index='0']").element as HTMLElement;
    expect(firstRow.style.transform).toBe("");
    expect(firstRow.className).not.toContain("absolute");

    // Simulate scrolling deep into the first video, then switching to a shorter video node.
    const scroller = wrapper.get(".transcript-rows").element as HTMLDivElement;
    scroller.scrollTop = 1_500;
    scroller.dispatchEvent(new Event("scroll"));
    await flushPromises();

    await wrapper.setProps({ node: videoNode() });
    await flushPromises();

    expect(scroller.scrollTop).toBe(0);
    expect(wrapper.text()).toContain("Opening");
    expect(wrapper.text()).toContain("I auditioned when I was nine");
  });

  it("places responsive split classes on a child of the @container host so wide mode splits video left and transcript right", () => {
    const wrapper = mount(SpaceTranscriptReadingSurface, {
      props: { node: videoNode() },
      global: { plugins: [createPinia(), i18n], stubs: { SpaceNodeTranscriptionAction: true } },
    });

    const host = wrapper.element;
    const layout = wrapper.get("[data-transcript-layout]").element;
    expect(host.className).toContain("@container");
    expect(host.className).not.toContain("@4xl:flex-row");
    expect(layout.parentElement).toBe(host);
    expect(layout.className).toContain("@4xl:flex-row");
  });

  it("shows capturing spinner and brief completion transition on frame capture", async () => {
    vi.useFakeTimers();
    try {
      let resolveCapture!: (node: SpaceCanvasNode | undefined) => void;
      captureMocks.captureVideoFrameToCanvas.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveCapture = resolve;
          }),
      );
      const wrapper = mount(SpaceTranscriptReadingSurface, {
        props: { node: videoNode() },
        global: { plugins: [createPinia(), i18n], stubs: { SpaceNodeTranscriptionAction: true } },
      });

      const button = wrapper.get('[data-testid="video-capture-frame"]');
      expect(button.attributes("aria-busy")).toBeUndefined();
      expect(wrapper.find('[data-testid="video-capture-overlay"]').exists()).toBe(false);

      await button.trigger("click");
      expect(button.attributes("aria-busy")).toBe("true");
      expect(button.attributes("disabled")).toBeDefined();
      expect(button.find('[role="status"]').exists()).toBe(true);
      expect(wrapper.find('[data-testid="video-capture-overlay"]').exists()).toBe(true);

      resolveCapture(
        createSpaceNode(
          {
            kind: "image",
            title: "Interview · 0:00",
            fileName: "video-frame-0s.png",
            assetPath: "/frame.png",
            sourceRevision: "sha256:frame",
          },
          { x: 0, y: 0 },
          "frame-1",
        ),
      );
      await flushPromises();

      expect(button.attributes("aria-busy")).toBeUndefined();
      expect(button.find('[role="status"]').exists()).toBe(false);
      expect(wrapper.find('[data-testid="video-capture-overlay"]').exists()).toBe(true);

      vi.advanceTimersByTime(1_500);
      await flushPromises();
      expect(wrapper.find('[data-testid="video-capture-overlay"]').exists()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
