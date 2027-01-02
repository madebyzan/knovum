import { flushPromises } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import { effectScope, reactive, shallowRef } from "vue";

import type { LiveTranscript } from "../conversation-transcript";
import { useConversationScroll } from "../use-conversation-scroll";

function createScroller(initialHeight = 1000, clientHeight = 400) {
  const el = document.createElement("div");
  let scrollHeight = initialHeight;
  let scrollTop = 0;
  Object.defineProperties(el, {
    scrollHeight: {
      get: () => scrollHeight,
      set: (value: number) => {
        scrollHeight = value;
      },
      configurable: true,
    },
    clientHeight: { get: () => clientHeight, configurable: true },
    scrollTop: {
      get: () => scrollTop,
      set: (value: number) => {
        scrollTop = Math.max(0, Math.min(value, Math.max(0, scrollHeight - clientHeight)));
      },
      configurable: true,
    },
  });
  return {
    el,
    setHeight(nextHeight: number) {
      scrollHeight = nextHeight;
    },
  };
}

describe("useConversationScroll", () => {
  it("stays pinned to the tail when layout shifts without user scroll intent, and unlocks on user wheel-up", async () => {
    const scope = effectScope();
    const { el, setHeight } = createScroller(1200, 400);
    const scrollerRef = shallowRef<HTMLDivElement | null>(el);
    const props = reactive<{
      rows: { id: string }[];
      live: LiveTranscript | undefined;
      loadingOlder: boolean;
      scrollKey: string;
      savedScrollTop: number | undefined;
    }>({
      rows: [{ id: "turn-1" }],
      live: [{ kind: "text", text: "Streaming..." }],
      loadingOlder: false,
      scrollKey: "conv-1",
      savedScrollTop: undefined,
    });
    const remember = vi.fn<(key: string, top: number | undefined) => void>();

    const scroll = scope.run(() =>
      useConversationScroll(scrollerRef, props, { loadOlder: () => {}, remember }),
    )!;
    await flushPromises();
    expect(scroll.atTail.value).toBe(true);
    expect(el.scrollTop).toBe(800);

    // Programmatic clamp (e.g. process timeline auto-collapsing before answer grows) must NOT detach atTail.
    el.scrollTop = 620;
    setHeight(1500);
    scroll.updateScrollPosition();
    expect(scroll.atTail.value).toBe(true);

    // Settling the live turn immediately re-pins to the bottom.
    props.live = undefined;
    await flushPromises();
    expect(el.scrollTop).toBe(1100);
    expect(scroll.atTail.value).toBe(true);

    // Genuine user upward wheel scroll detaches from tail.
    el.dispatchEvent(new WheelEvent("wheel", { deltaY: -120 }));
    el.scrollTop = 500;
    scroll.updateScrollPosition();
    expect(scroll.atTail.value).toBe(false);

    // Leaving while scrolled up saves the numeric offset; leaving at tail clears it.
    props.scrollKey = "conv-2";
    await flushPromises();
    expect(remember).toHaveBeenCalledWith("conv-1", 500);

    scope.stop();
  });

  it("never remembers a scroll offset for an empty unsent conversation key", async () => {
    const scope = effectScope();
    const { el } = createScroller(600, 400);
    const scrollerRef = shallowRef<HTMLDivElement | null>(el);
    const props = reactive({
      rows: [] as { id: string }[],
      live: undefined as LiveTranscript | undefined,
      loadingOlder: false,
      scrollKey: "",
      savedScrollTop: undefined as number | undefined,
    });
    const remember = vi.fn<(key: string, top: number | undefined) => void>();

    scope.run(() => useConversationScroll(scrollerRef, props, { loadOlder: () => {}, remember }));
    await flushPromises();
    props.scrollKey = "conv-new";
    await flushPromises();

    expect(remember).not.toHaveBeenCalled();
    scope.stop();
  });

  it("does not jump to the bottom when a settled conversation expands in height (e.g. opening process timeline)", async () => {
    const scope = effectScope();
    const { el, setHeight } = createScroller(600, 400);
    const scrollerRef = shallowRef<HTMLDivElement | null>(el);
    const props = reactive({
      rows: [{ id: "turn-1" }],
      live: undefined as LiveTranscript | undefined,
      loadingOlder: false,
      scrollKey: "conv-settled",
      savedScrollTop: undefined as number | undefined,
    });
    const scroll = scope.run(() =>
      useConversationScroll(scrollerRef, props, { loadOlder: () => {}, remember: () => {} }),
    )!;
    await flushPromises();
    expect(scroll.atTail.value).toBe(true);
    expect(el.scrollTop).toBe(200);

    // User clicks to expand a 41-step process timeline inside the settled turn.
    el.dispatchEvent(new Event("pointerdown"));
    setHeight(2400);
    await flushPromises();
    expect(el.scrollTop).toBe(200);

    scope.stop();
  });
});
