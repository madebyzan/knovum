import { onBeforeUnmount, shallowRef, type Ref } from "vue";

const DRAG_THRESHOLD_PX = 6;

export function useImageGroupDrag(options: {
  readonly isEditable: Ref<boolean>;
  readonly getCount: () => number;
  readonly onReorder: (from: number, to: number) => void;
}) {
  const dragSourceIndex = shallowRef<number | null>(null);
  const dragTargetIndex = shallowRef<number | null>(null);
  let pending: { index: number; startX: number; startY: number; active: boolean } | null = null;
  let suppressNextClick = false;

  function clear() {
    globalThis.removeEventListener("pointermove", onMove);
    globalThis.removeEventListener("pointerup", onUp);
    globalThis.removeEventListener("pointercancel", clear);
    pending = null;
    dragSourceIndex.value = null;
    dragTargetIndex.value = null;
  }

  function onMove(event: PointerEvent) {
    if (!pending) return;
    if (!pending.active) {
      if (Math.hypot(event.clientX - pending.startX, event.clientY - pending.startY) < DRAG_THRESHOLD_PX) {
        return;
      }
      pending.active = true;
      dragSourceIndex.value = pending.index;
    }
    const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-image-tile-index]");
    const rawIdx = hit?.getAttribute("data-image-tile-index");
    const idx = rawIdx !== null && rawIdx !== undefined ? Number(rawIdx) : null;
    dragTargetIndex.value = idx !== null && idx !== pending.index ? idx : null;
  }

  function onUp() {
    const active = pending?.active ? { from: pending.index, to: dragTargetIndex.value } : null;
    clear();
    if (!active) return;
    suppressNextClick = true;
    if (active.to !== null) options.onReorder(active.from, active.to);
  }

  function startDrag(index: number, event: PointerEvent) {
    if (!options.isEditable.value || event.button !== 0 || options.getCount() < 2) return;
    pending = { index, startX: event.clientX, startY: event.clientY, active: false };
    globalThis.addEventListener("pointermove", onMove, { passive: true });
    globalThis.addEventListener("pointerup", onUp);
    globalThis.addEventListener("pointercancel", clear);
  }

  function consumeSuppressedClick(): boolean {
    if (!suppressNextClick) return false;
    suppressNextClick = false;
    return true;
  }

  onBeforeUnmount(clear);
  return { dragSourceIndex, dragTargetIndex, startDrag, consumeSuppressedClick };
}
