<script setup lang="ts">
import { useElementSize } from "@vueuse/core";
import { onScopeDispose, shallowRef, useTemplateRef, watch } from "vue";

import type {
  CanvasPoint,
  CanvasRect,
  CanvasViewport,
} from "../../../canvas/core/contracts/canvas-editor-port";
import { screenPointFromCanvas } from "../../../canvas/core/viewport-math";
import { useSurfaceTriggerOpen } from "../../../canvas/host/presentation/use-surface-trigger-open";
import { getCanvasEditorSession } from "../../../session/canvas/editor-session";
import { type SurfaceRect, type SurfaceSide } from "./selection-surface-geometry";
import { placeSelectionSurface } from "./selection-surface-placement";

const props = defineProps<{
  bounds?: CanvasRect | undefined;
  canvasToViewportPoint(point: CanvasPoint): CanvasPoint;
  safeArea: { top: number; right: number; bottom: number; left: number };
  reserved: readonly SurfaceRect[];
  selectionKey: string;
  gap?: number;
  kind: "actions" | "compact-editor" | "inspector";
}>();
const emit = defineEmits<{ ready: [] }>();
const editorSession = getCanvasEditorSession();
const host = useTemplateRef<HTMLElement>("host");
const toolbar = useTemplateRef<HTMLElement>("toolbar");
const content = useTemplateRef<HTMLElement>("content");
const hostSize = useElementSize(host);
const contentSize = useElementSize(content);
const transientOpen = useSurfaceTriggerOpen(toolbar);
const availableHeight = shallowRef<number>();
let previousSide: SurfaceSide | undefined;
let readyEmitted = false;

watch(
  () => [props.selectionKey, props.kind],
  () => {
    previousSide = undefined;
    readyEmitted = false;
  },
  { flush: "sync" },
);

function hasMeasurableAnchor(viewport: CanvasViewport | undefined): boolean {
  const editorReady = !editorSession.activeEditor || Boolean(editorSession.activeEditor.value);
  return Boolean(
    props.bounds &&
    viewport &&
    editorReady &&
    hostSize.width.value &&
    hostSize.height.value &&
    contentSize.width.value &&
    contentSize.height.value,
  );
}

function hideToolbar(el: HTMLElement) {
  el.style.visibility = "hidden";
  delete el.dataset.side;
}

function hasFiniteViewport(viewport: CanvasViewport | undefined): viewport is CanvasViewport {
  return Boolean(
    viewport &&
    Number.isFinite(viewport.x) &&
    Number.isFinite(viewport.y) &&
    Number.isFinite(viewport.zoom) &&
    viewport.zoom > 0,
  );
}

function projectSelectionRect(bounds: CanvasRect, viewport: CanvasViewport | undefined): SurfaceRect {
  const endPoint = { x: bounds.x + bounds.width, y: bounds.y + bounds.height };
  const live = hasFiniteViewport(viewport);
  const start = live ? screenPointFromCanvas(bounds, viewport) : props.canvasToViewportPoint(bounds);
  const end = live ? screenPointFromCanvas(endPoint, viewport) : props.canvasToViewportPoint(endPoint);
  return { left: start.x, top: start.y, right: end.x, bottom: end.y };
}

function syncPlacement(viewport: CanvasViewport | undefined) {
  const el = toolbar.value;
  if (!el) return;
  const bounds = props.bounds;
  if (!hasMeasurableAnchor(viewport) || !bounds) return hideToolbar(el);
  const placed = placeSelectionSurface({
    selection: projectSelectionRect(bounds, viewport),
    reserved: props.reserved,
    viewport: { width: hostSize.width.value, height: hostSize.height.value },
    insets: props.safeArea,
    surface: {
      width: contentSize.width.value,
      height: contentSize.height.value,
    },
    kind: props.kind,
    gap: props.gap ?? 34,
    lockSide: transientOpen.value,
    ...(previousSide ? { previousSide } : {}),
  });
  if (!placed) return hideToolbar(el);
  previousSide = placed.side;
  el.style.visibility = "visible";
  el.style.transform = `translate3d(${Math.round(placed.left)}px, ${Math.round(placed.top)}px, 0)`;
  el.style.maxHeight = `${placed.maxHeight}px`;
  el.dataset.side = placed.side;
  if (availableHeight.value !== placed.maxHeight) availableHeight.value = placed.maxHeight;
  if (!readyEmitted) {
    readyEmitted = true;
    emit("ready");
  }
}

watch(
  [
    toolbar,
    () => props.bounds,
    () => props.reserved,
    () => props.safeArea,
    () => props.gap,
    () => props.kind,
    () => props.selectionKey,
    () => hostSize.width.value,
    () => hostSize.height.value,
    () => contentSize.width.value,
    () => contentSize.height.value,
    transientOpen,
  ],
  () => syncPlacement(editorSession.getLiveViewport()),
  { flush: "post", immediate: true },
);
onScopeDispose(editorSession.observeViewportFrames(syncPlacement));
</script>

<template>
  <div ref="host" class="pointer-events-none absolute inset-0">
    <div
      v-if="bounds"
      ref="toolbar"
      class="pointer-events-auto absolute top-0 left-0 w-max will-change-transform motion-reduce:transition-none"
      :class="kind === 'actions' ? '' : 'overflow-x-hidden overflow-y-auto overscroll-contain'"
      style="visibility: hidden"
    >
      <div ref="content" class="w-max">
        <slot
          :available-width="Math.max(0, hostSize.width.value - safeArea.left - safeArea.right)"
          :available-height="availableHeight"
        />
      </div>
    </div>
  </div>
</template>
