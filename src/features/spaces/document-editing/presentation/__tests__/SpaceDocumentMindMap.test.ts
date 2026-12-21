import type { Editor } from "@tiptap/vue-3";
import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";

import { i18n } from "../../../../../foundation/i18n/instance";
import { readMindMapViewPreferences, writeMindMapViewPreferences } from "../mind-map/mind-map-preferences";
import SpaceDocumentMindMap from "../mind-map/SpaceDocumentMindMap.vue";

const noop = () => {};

function stubCanvasContext() {
  const ctx = {
    font: "",
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    globalAlpha: 1,
    textAlign: "start",
    textBaseline: "alphabetic",
    measureText: (text: string) => ({ width: text.length * 8 }),
    setTransform: noop,
    clearRect: noop,
    save: noop,
    restore: noop,
    transform: noop,
    beginPath: noop,
    rect: noop,
    roundRect: noop,
    clip: noop,
    fill: noop,
    stroke: noop,
    fillRect: noop,
    fillText: noop,
    drawImage: noop,
  } as unknown as CanvasRenderingContext2D;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx);
  if (typeof OffscreenCanvas !== "undefined") {
    vi.spyOn(OffscreenCanvas.prototype, "getContext").mockReturnValue(
      ctx as unknown as OffscreenCanvasRenderingContext2D,
    );
  }
}

describe("SpaceDocumentMindMap", () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("preserves Markmap theme scope classes on the canvas and skips redundant rebuilds on revisit", async () => {
    vi.useFakeTimers();
    stubCanvasContext();
    const getMarkdown = vi.fn<() => string>(() => "## Section A\n\n- Alpha\n\n## Section B\n\n- Beta");
    const editor = {
      isDestroyed: false,
      getMarkdown,
      on: noop,
      off: noop,
    } as unknown as Editor;

    const wrapper = mount(SpaceDocumentMindMap, {
      props: {
        editor,
        title: "Architecture",
        active: true,
        groundedCitations: [],
      },
      global: { plugins: [i18n] },
    });

    await vi.runAllTimersAsync();
    await nextTick();

    const canvas = wrapper.get('[data-testid="markmap-canvas"]').element as HTMLCanvasElement;
    const classes = [...canvas.classList];
    expect(classes).toContain("markmap");
    expect(classes.some((name) => /^markmap-[a-z0-9]+$/u.test(name))).toBe(true);
    expect(getMarkdown).toHaveBeenCalledTimes(1);

    await wrapper.setProps({ active: false });
    await wrapper.setProps({ active: true });
    await vi.runAllTimersAsync();
    await nextTick();

    expect(getMarkdown).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  it("persists layout/style preferences safely and falls back cleanly on unknown stored values", () => {
    expect(readMindMapViewPreferences()).toEqual({ layoutId: "two-sided", themeId: "minimal" });

    writeMindMapViewPreferences({ layoutId: "tree", themeId: "classic" });
    expect(readMindMapViewPreferences()).toEqual({ layoutId: "tree", themeId: "classic" });

    localStorage.setItem(
      "knovum.mindMap.viewPreferences",
      JSON.stringify({ layoutId: "org-chart", themeId: "legacy" }),
    );
    expect(readMindMapViewPreferences()).toEqual({ layoutId: "two-sided", themeId: "minimal" });
  });
});
