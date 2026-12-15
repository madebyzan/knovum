import type { Editor } from "@tiptap/vue-3";
import { useRafFn } from "@vueuse/core";
import { onBeforeUnmount, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

import { moveTopLevelBlockToIndex } from "../tiptap-block-actions";
import {
  measureBlockAtPoint,
  measureTopLevelBlocks,
  resolveBlockDropSlot,
  type BlockDropSlot,
  type TopLevelBlockMetric,
} from "../tiptap-block-gutter";
import { setBlockDragSource, setBlockMenuHighlight } from "../tiptap-block-highlight";

interface BlockDragGhost {
  readonly x: number;
  readonly y: number;
  readonly label: string;
}

const DRAG_THRESHOLD_PX = 4;
const EDGE_SCROLL_ZONE = 56;
const EDGE_SCROLL_STEP = 10;

export function useSpaceTiptapBlockDrag(options: {
  readonly editor: MaybeRefOrGetter<Editor>;
  readonly proseHost: MaybeRefOrGetter<HTMLElement | null>;
  readonly scrollRoot: MaybeRefOrGetter<HTMLElement | null>;
  readonly suppressed?: MaybeRefOrGetter<boolean>;
}) {
  const hovered = shallowRef<TopLevelBlockMetric | null>(null);
  const locked = shallowRef<TopLevelBlockMetric | null>(null);
  const menuOpen = shallowRef(false);
  const dragging = shallowRef(false);
  const dropSlot = shallowRef<BlockDropSlot | null>(null);
  const ghost = shallowRef<BlockDragGhost | null>(null);

  let dragStart: { x: number; y: number; block: TopLevelBlockMetric } | null = null;
  let dragMetrics: readonly TopLevelBlockMetric[] | null = null;
  let pendingHoverY = 0;
  let latestClientY = 0;

  function resolveHoveredMetric(host: HTMLElement): TopLevelBlockMetric | null {
    return measureBlockAtPoint(toValue(options.editor), host, pendingHoverY);
  }

  const hoverRaf = useRafFn(
    () => {
      if (isGutterSuppressed()) return hideHovered();
      const host = toValue(options.proseHost);
      if (!host) return;
      const next = resolveHoveredMetric(host);
      if (next?.pos === hovered.value?.pos && next?.handleTop === hovered.value?.handleTop) return;
      hovered.value = next;
    },
    { immediate: false, once: true },
  );

  function updateDragTarget(clientX: number, clientY: number) {
    latestClientY = clientY;
    const host = toValue(options.proseHost);
    if (!host || !dragStart) return;
    const metrics = (dragMetrics ??= measureTopLevelBlocks(toValue(options.editor), host));
    const yInHost = clientY - host.getBoundingClientRect().top;
    dropSlot.value = resolveBlockDropSlot(metrics, yInHost);
    ghost.value = { x: clientX + 14, y: clientY - 12, label: dragStart.block.label };
  }

  const autoScrollRaf = useRafFn(
    () => {
      const root = toValue(options.scrollRoot);
      if (!dragging.value || !root) {
        autoScrollRaf.pause();
        return;
      }
      const rect = root.getBoundingClientRect();
      if (latestClientY < rect.top + EDGE_SCROLL_ZONE) root.scrollTop -= EDGE_SCROLL_STEP;
      else if (latestClientY > rect.bottom - EDGE_SCROLL_ZONE) root.scrollTop += EDGE_SCROLL_STEP;
      if (ghost.value) updateDragTarget(ghost.value.x - 14, latestClientY);
    },
    { immediate: false },
  );

  function clearDrag() {
    autoScrollRaf.pause();
    globalThis.removeEventListener("pointermove", onWindowPointerMove);
    globalThis.removeEventListener("pointerup", onWindowPointerUp);
    globalThis.removeEventListener("pointercancel", clearDrag);
    globalThis.removeEventListener("keydown", handleEscape);
    dragStart = null;
    dragMetrics = null;
    dragging.value = false;
    dropSlot.value = null;
    ghost.value = null;
    setBlockDragSource(toValue(options.editor), null);
  }

  function handleEscape(event: KeyboardEvent) {
    if (event.key === "Escape" && dragging.value) {
      event.preventDefault();
      clearDrag();
    }
  }

  function onWindowPointerMove(event: PointerEvent) {
    if (!dragStart) return;
    const moved = Math.hypot(event.clientX - dragStart.x, event.clientY - dragStart.y);
    if (!dragging.value && moved >= DRAG_THRESHOLD_PX) {
      dragging.value = true;
      menuOpen.value = false;
      const host = toValue(options.proseHost);
      dragMetrics = host ? measureTopLevelBlocks(toValue(options.editor), host) : null;
      setBlockDragSource(toValue(options.editor), dragStart.block.pos);
      autoScrollRaf.resume();
    }
    if (dragging.value) updateDragTarget(event.clientX, event.clientY);
  }

  function onWindowPointerUp() {
    if (!dragStart) return;
    const { block } = dragStart;
    if (dragging.value) {
      const slot = dropSlot.value;
      clearDrag();
      if (slot) moveTopLevelBlockToIndex(toValue(options.editor), block.index, slot.targetIndex);
      hovered.value = null;
      return;
    }
    clearDrag();
    locked.value = block;
    menuOpen.value = true;
  }

  function onHandlePointerDown(event: PointerEvent) {
    if (event.button !== 0 || !hovered.value || !toValue(options.editor).isEditable) return;
    event.preventDefault();
    hoverRaf.pause();
    dragStart = { x: event.clientX, y: event.clientY, block: hovered.value };
    globalThis.addEventListener("pointermove", onWindowPointerMove, { passive: true });
    globalThis.addEventListener("pointerup", onWindowPointerUp);
    globalThis.addEventListener("pointercancel", clearDrag);
    globalThis.addEventListener("keydown", handleEscape);
  }

  function isGutterSuppressed() {
    const ed = toValue(options.editor);
    return Boolean(
      toValue(options.suppressed) ||
      menuOpen.value ||
      dragging.value ||
      !ed.isEditable ||
      !ed.state.selection.empty ||
      ed.view.dom.classList.contains("resize-cursor"),
    );
  }

  function hideHovered() {
    hoverRaf.pause();
    if (!menuOpen.value && !dragging.value) hovered.value = null;
  }

  function onHostPointerMove(event: PointerEvent) {
    if (event.buttons !== 0 || isGutterSuppressed()) return hideHovered();
    pendingHoverY = event.clientY;
    hoverRaf.resume();
  }

  watch(
    () => toValue(options.editor),
    (instance, _prev, cleanup) => {
      const onSelection = () => {
        if (!instance.state.selection.empty) hideHovered();
      };
      instance.on("selectionUpdate", onSelection);
      cleanup(() => instance.off("selectionUpdate", onSelection));
    },
    { immediate: true },
  );
  watch(
    () => toValue(options.suppressed),
    (suppressed) => suppressed && hideHovered(),
  );
  watch(menuOpen, (open) => {
    setBlockMenuHighlight(toValue(options.editor), open ? (locked.value?.pos ?? null) : null);
    if (!open) locked.value = null;
  });
  onBeforeUnmount(() => {
    clearDrag();
    setBlockMenuHighlight(toValue(options.editor), null);
  });

  return {
    hovered,
    locked,
    menuOpen,
    dragging,
    dropSlot,
    ghost,
    onHandlePointerDown,
    onHostPointerMove,
    hideHovered,
  };
}
