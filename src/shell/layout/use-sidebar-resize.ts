import { tryOnScopeDispose } from "@vueuse/core";
import { clamp } from "es-toolkit";
import { shallowRef } from "vue";

/**
 * One sash: the divider between a sidebar and the work area.
 *
 * The gesture owns the pointer through pointer capture, so it ends on this element no matter where the
 * pointer travels, and it writes the width the caller already owns. Pulling past `minWidthPx` applies a
 * smooth rubber-band damping offset (`collapseOffsetPx` / `collapseProgress`) rather than freezing dead
 * against a wall; crossing `COLLAPSE_DRAG_OVERSHOOT_PX` seamlessly hands off into the panel collapse
 * animation while restoring the pre-drag width for the next open.
 */

export const COLLAPSE_DRAG_OVERSHOOT_PX = 48;
const COLLAPSE_DAMPING_FACTOR = 0.42;

interface SidebarResizeGeometry {
  minWidthPx: number;
  maxWidthPx: number;
}

interface SidebarResizeOptions {
  /** A leading sidebar grows as the pointer moves right, a trailing one as it moves left. */
  edge: "leading" | "trailing";
  geometry: SidebarResizeGeometry;
  defaultWidthPx?: number | undefined;
  width(): number;
  onResize(value: number): void;
  onCommit(): void;
  onCollapse?: (() => void) | undefined;
  onDraggingChange?: ((dragging: boolean) => void) | undefined;
  onOvershootChange?: ((offsetPx: number, progress: number) => void) | undefined;
}

const KEYBOARD_STEP = 16;
/** The pointer leaves the handle the moment the drag starts, so the resize cursor becomes the document's. */
const DRAGGING_ATTRIBUTE = "data-sash-dragging";

function setDocumentDragging(active: boolean) {
  document.documentElement.toggleAttribute(DRAGGING_ATTRIBUTE, active);
}

function clampWidth(value: number, geometry: SidebarResizeGeometry) {
  return clamp(Math.round(value), geometry.minWidthPx, geometry.maxWidthPx);
}

function keyboardWidth(key: string, widthPx: number, geometry: SidebarResizeGeometry, grow: number) {
  if (key === "Home") return geometry.minWidthPx;
  if (key === "End") return geometry.maxWidthPx;
  if (key === "ArrowLeft") return widthPx - KEYBOARD_STEP * grow;
  if (key === "ArrowRight") return widthPx + KEYBOARD_STEP * grow;
  return undefined;
}

export function useSidebarResize(options: SidebarResizeOptions) {
  const dragging = shallowRef(false);
  const collapseArmed = shallowRef(false);
  const collapseOffsetPx = shallowRef(0);
  const collapseProgress = shallowRef(0);
  const grow = options.edge === "leading" ? 1 : -1;
  let originX = 0;
  let originWidth = 0;

  function setOvershoot(offsetPx: number, progress: number) {
    if (collapseOffsetPx.value === offsetPx && collapseProgress.value === progress) return;
    collapseOffsetPx.value = offsetPx;
    collapseProgress.value = progress;
    options.onOvershootChange?.(offsetPx, progress);
  }

  function finishDragging() {
    if (!dragging.value) return;
    dragging.value = false;
    collapseArmed.value = false;
    setOvershoot(0, 0);
    setDocumentDragging(false);
    options.onDraggingChange?.(false);
  }

  function begin(event: PointerEvent) {
    if (event.button !== 0 || !(event.currentTarget instanceof HTMLElement)) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    originX = event.clientX;
    originWidth = options.width();
    collapseArmed.value = false;
    setOvershoot(0, 0);
    dragging.value = true;
    setDocumentDragging(true);
    options.onDraggingChange?.(true);
  }

  function move(event: PointerEvent) {
    if (!dragging.value) return;
    const rawWidth = originWidth + (event.clientX - originX) * grow;
    if (options.onCollapse && rawWidth <= options.geometry.minWidthPx - COLLAPSE_DRAG_OVERSHOOT_PX) {
      // Seamlessly hand off into collapse animation and restore pre-drag width for the next open.
      finishDragging();
      options.onResize(clampWidth(originWidth, options.geometry));
      options.onCollapse();
      return;
    }
    if (options.onCollapse && rawWidth < options.geometry.minWidthPx) {
      const overshoot = options.geometry.minWidthPx - rawWidth;
      const progress = clamp(overshoot / COLLAPSE_DRAG_OVERSHOOT_PX, 0, 1);
      collapseArmed.value = true;
      setOvershoot(Math.round(overshoot * COLLAPSE_DAMPING_FACTOR), progress);
    } else {
      collapseArmed.value = false;
      setOvershoot(0, 0);
    }
    options.onResize(clampWidth(rawWidth, options.geometry));
  }

  function end() {
    if (!dragging.value) return;
    finishDragging();
    options.onCommit();
  }

  function reset() {
    if (options.defaultWidthPx === undefined) return;
    options.onResize(clampWidth(options.defaultWidthPx, options.geometry));
    options.onCommit();
  }

  tryOnScopeDispose(() => {
    if (dragging.value) finishDragging();
  });

  function keydown(event: KeyboardEvent) {
    const next = keyboardWidth(event.key, options.width(), options.geometry, grow);
    if (next === undefined) return;
    event.preventDefault();
    options.onResize(clampWidth(next, options.geometry));
    options.onCommit();
  }

  return {
    begin,
    collapseArmed,
    collapseOffsetPx,
    collapseProgress,
    dragging,
    end,
    keydown,
    move,
    reset,
  };
}
