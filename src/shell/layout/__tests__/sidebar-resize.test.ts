import { describe, expect, it } from "vitest";
import { effectScope } from "vue";

import { COLLAPSE_DRAG_OVERSHOOT_PX, useSidebarResize } from "../use-sidebar-resize";

const geometry = { minWidthPx: 200, maxWidthPx: 320 };

function createSash(
  edge: "leading" | "trailing",
  startWidth = 240,
  options?: { withCollapse?: boolean; defaultWidthPx?: number },
) {
  const state = { commits: 0, collapses: 0, width: startWidth };
  const sash = useSidebarResize({
    edge,
    geometry,
    defaultWidthPx: options?.defaultWidthPx,
    width: () => state.width,
    onResize: (value) => (state.width = value),
    onCommit: () => state.commits++,
    onCollapse: options?.withCollapse ? () => state.collapses++ : undefined,
  });
  return { sash, state };
}

function pointer(clientX: number, button = 0) {
  const element = document.createElement("div");
  const captured: number[] = [];
  element.setPointerCapture = (id: number) => captured.push(id);
  const event = {
    button,
    clientX,
    currentTarget: element,
    pointerId: 7,
    preventDefault: () => undefined,
  } as unknown as PointerEvent;
  return { captured, event };
}

describe("sidebar sash gesture", () => {
  it("tracks the pointer and takes pointer capture so the gesture ends on the handle", () => {
    const { sash, state } = createSash("leading");
    const down = pointer(500);

    sash.begin(down.event);
    expect(sash.dragging.value).toBe(true);
    expect(down.captured).toEqual([7]);

    sash.move(pointer(540).event);
    expect(state.width).toBe(280);
    sash.move(pointer(520).event);
    expect(state.width).toBe(260);
  });

  it("measures every frame from the gesture origin, so the width cannot drift", () => {
    const { sash, state } = createSash("leading", 220);
    sash.begin(pointer(400).event);

    sash.move(pointer(420).event);
    sash.move(pointer(420).event);
    sash.move(pointer(420).event);

    expect(state.width).toBe(240);
  });

  it("grows a trailing sidebar as the pointer moves the other way", () => {
    const { sash, state } = createSash("trailing", 240);
    sash.begin(pointer(900).event);

    sash.move(pointer(860).event);

    expect(state.width).toBe(280);
  });

  it("clamps at the geometry when no collapse handler is attached", () => {
    const { sash, state } = createSash("leading", 240);
    sash.begin(pointer(500).event);

    sash.move(pointer(0).event);
    expect(state.width).toBe(geometry.minWidthPx);

    sash.move(pointer(5000).event);
    expect(state.width).toBe(geometry.maxWidthPx);
  });

  it("immediately snaps closed on crossing the overshoot threshold and restores pre-drag width", () => {
    const { sash, state } = createSash("leading", 260, { withCollapse: true });
    sash.begin(pointer(500).event);

    // Pull slightly past minWidthPx -> arms collapse cue with damped overshoot offset without closing yet
    sash.move(pointer(500 - 70).event);
    expect(sash.collapseArmed.value).toBe(true);
    expect(sash.collapseOffsetPx.value).toBeGreaterThan(0);
    expect(sash.collapseProgress.value).toBeGreaterThan(0);
    expect(sash.collapseProgress.value).toBeLessThan(1);
    expect(state.collapses).toBe(0);

    // Cross minWidthPx - COLLAPSE_DRAG_OVERSHOOT_PX -> snaps shut immediately
    sash.move(pointer(500 - (260 - (geometry.minWidthPx - COLLAPSE_DRAG_OVERSHOOT_PX))).event);
    expect(state.collapses).toBe(1);
    expect(state.commits).toBe(0);
    expect(state.width).toBe(260);
    expect(sash.dragging.value).toBe(false);
    expect(sash.collapseArmed.value).toBe(false);
  });

  it("resets width to defaultWidthPx on double-click reset", () => {
    const { sash, state } = createSash("trailing", 300, { defaultWidthPx: 240 });

    sash.reset();
    expect(state.width).toBe(240);
    expect(state.commits).toBe(1);
  });

  it("commits once the pointer is released, and ignores a release it never owned", () => {
    const { sash, state } = createSash("leading");

    sash.end();
    expect(state.commits).toBe(0);

    sash.begin(pointer(500).event);
    sash.move(pointer(520).event);
    sash.end();

    expect(state.commits).toBe(1);
    expect(sash.dragging.value).toBe(false);
  });

  it("states the gesture on the document, because the pointer spends it over the work area", () => {
    const { sash } = createSash("leading");
    expect(document.documentElement.hasAttribute("data-sash-dragging")).toBe(false);

    sash.begin(pointer(500).event);
    expect(document.documentElement.hasAttribute("data-sash-dragging")).toBe(true);

    sash.end();
    expect(document.documentElement.hasAttribute("data-sash-dragging")).toBe(false);
  });

  it("cleans up document dragging attribute when its scope is disposed during a gesture", () => {
    const scope = effectScope();
    let sash!: ReturnType<typeof useSidebarResize>;
    scope.run(() => {
      sash = createSash("leading").sash;
    });
    sash.begin(pointer(500).event);
    expect(document.documentElement.hasAttribute("data-sash-dragging")).toBe(true);

    scope.stop();
    expect(document.documentElement.hasAttribute("data-sash-dragging")).toBe(false);
  });

  it("ignores moves outside a gesture and non-primary buttons", () => {
    const { sash, state } = createSash("leading", 240);

    sash.move(pointer(900).event);
    expect(state.width).toBe(240);

    sash.begin(pointer(500, 2).event);
    expect(sash.dragging.value).toBe(false);
  });

  it("resizes from the keyboard in the direction the sidebar grows", () => {
    const { sash, state } = createSash("leading", 240);

    sash.keydown(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    expect(state.width).toBe(256);
    sash.keydown(new KeyboardEvent("keydown", { key: "ArrowLeft" }));
    expect(state.width).toBe(240);

    sash.keydown(new KeyboardEvent("keydown", { key: "Home" }));
    expect(state.width).toBe(geometry.minWidthPx);
    sash.keydown(new KeyboardEvent("keydown", { key: "End" }));
    expect(state.width).toBe(geometry.maxWidthPx);

    expect(state.commits).toBe(4);
  });

  it("inverts keyboard direction for a trailing sidebar", () => {
    const { sash, state } = createSash("trailing", 240);

    sash.keydown(new KeyboardEvent("keydown", { key: "ArrowLeft" }));

    expect(state.width).toBe(256);
  });

  it("leaves unrelated keys to the application", () => {
    const { sash, state } = createSash("leading", 240);

    sash.keydown(new KeyboardEvent("keydown", { key: "Enter" }));

    expect(state.width).toBe(240);
    expect(state.commits).toBe(0);
  });
});
