import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";

import { i18n } from "../../../../../foundation/i18n/instance";
import { readMindMapViewPreferences, writeMindMapViewPreferences } from "../mind-map-preferences";
import SpaceMarkdownMindMap from "../SpaceMarkdownMindMap.vue";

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

describe("SpaceMarkdownMindMap", () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("preserves Markmap theme scope classes, auto-focuses on activation, and skips redundant rebuilds", async () => {
    vi.useFakeTimers();
    stubCanvasContext();
    const readMarkdown = vi.fn<() => string>(() => "## Section A\n\n- Alpha\n\n## Section B\n\n- Beta");

    const wrapper = mount(SpaceMarkdownMindMap, {
      attachTo: document.body,
      props: {
        title: "Architecture",
        active: true,
        revision: 1,
        readMarkdown,
        citations: "preview",
      },
      global: { plugins: [i18n] },
    });

    await vi.runAllTimersAsync();
    await nextTick();

    const surface = wrapper.get('[data-testid="document-mind-map"]').element;
    expect(document.activeElement).toBe(surface);

    const canvas = wrapper.get('[data-testid="markmap-canvas"]').element as HTMLCanvasElement;
    const classes = [...canvas.classList];
    expect(classes).toContain("markmap");
    expect(classes.some((name) => /^markmap-[a-z0-9]+$/u.test(name))).toBe(true);
    expect(readMarkdown).toHaveBeenCalledTimes(1);

    await wrapper.setProps({ active: false });
    await wrapper.setProps({ active: true });
    await vi.runAllTimersAsync();
    await nextTick();

    expect(readMarkdown).toHaveBeenCalledTimes(1);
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
