import { tryOnScopeDispose } from "@vueuse/core";
import { clamp } from "es-toolkit";
import { shallowRef } from "vue";

/**
 * One sash: the divider between a sidebar and the work area.
 *
 * The gesture owns the pointer through pointer capture, so it ends on this element no matter where the
 * pointer travels, and it writes the width the caller already owns. Pulling sufficiently past `minWidthPx`
 * arms a clean snap-to-collapse on release while restoring the pre-drag width for the next open.
 */

export const COLLAPSE_DRAG_OVERSHOOT_PX = 56;

interface SidebarResizeGeometry {
  minWidthPx: number;
  maxWidthPx: number;
}

interface SidebarResizeOptions {
  /** A leading sidebar grows as the pointer moves right, a trailing one as it moves left. */
  edge: "leading" | "trailing";
  geometry: SidebarResizeGeometry;
  defaultWidthPx?: number;
  width(): number;
  onResize(value: number): void;
  onCommit(): void;
  onCollapse?(): void;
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

function keyboardWidth(key: string, width: number, geometry: SidebarResizeGeometry, grow: number) {
  if (key === "Home") return geometry.minWidthPx;
  if (key === "End") return geometry.maxWidthPx;
  if (key === "ArrowLeft") return width - KEYBOARD_STEP * grow;
  if (key === "ArrowRight") return width + KEYBOARD_STEP * grow;
  return undefined;
}

export function useSidebarResize(options: SidebarResizeOptions) {
  const dragging = shallowRef(false);
  const collapseArmed = shallowRef(false);
  const grow = options.edge === "leading" ? 1 : -1;
  let originX = 0;
  let originWidth = 0;

  function begin(event: PointerEvent) {
    if (event.button !== 0 || !(event.currentTarget instanceof HTMLElement)) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    originX = event.clientX;
    originWidth = options.width();
    collapseArmed.value = false;
    dragging.value = true;
    setDocumentDragging(true);
  }

  function move(event: PointerEvent) {
    if (!dragging.value) return;
    const rawWidth = originWidth + (event.clientX - originX) * grow;
    if (options.onCollapse && rawWidth <= options.geometry.minWidthPx - COLLAPSE_DRAG_OVERSHOOT_PX) {
      collapseArmed.value = true;
      options.onResize(options.geometry.minWidthPx);
      return;
    }
    collapseArmed.value = false;
    options.onResize(clampWidth(rawWidth, options.geometry));
  }

  function end() {
    if (!dragging.value) return;
    const shouldCollapse = collapseArmed.value && Boolean(options.onCollapse);
    dragging.value = false;
    collapseArmed.value = false;
    setDocumentDragging(false);
    if (shouldCollapse) {
      // Restore the pre-drag width so reopening the sidebar does not leave it stuck at minWidthPx.
      options.onResize(clampWidth(originWidth, options.geometry));
      options.onCollapse?.();
      return;
    }
    options.onCommit();
  }

  function reset() {
    if (options.defaultWidthPx === undefined) return;
    options.onResize(clampWidth(options.defaultWidthPx, options.geometry));
    options.onCommit();
  }

  tryOnScopeDispose(() => {
    if (dragging.value) setDocumentDragging(false);
  });

  function keydown(event: KeyboardEvent) {
    const next = keyboardWidth(event.key, options.width(), options.geometry, grow);
    if (next === undefined) return;
    event.preventDefault();
    options.onResize(clampWidth(next, options.geometry));
    options.onCommit();
  }

  return { begin, collapseArmed, dragging, end, keydown, move, reset };
}
