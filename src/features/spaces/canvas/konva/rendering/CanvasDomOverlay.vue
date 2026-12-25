<script setup lang="ts">
import { useTimeoutFn } from "@vueuse/core";
import { computed, inject, onScopeDispose, provide, shallowRef, useTemplateRef, watch } from "vue";

import { SPACE_PUBLISH_SUMMARIES_KEY } from "../../../session/publish-summaries-key";
import { canvasDisplayZoomPercent } from "../../core/canvas-zoom";
import { canvasPreviewPolicy } from "../../core/preview-policy";
import type { CanvasNodeLayoutV1 } from "../../core/schema/document";
import { canvasPreviewZoomKey } from "../../host/viewport-zoom";
import type { CanvasDragChannel, CanvasDragTranslation } from "../interaction/drag-translation";
import type { CanvasScene } from "../scene/canvas-scene";
import { canvasFocusNodeOpacity } from "../scene/focus-dimming";
import type { CanvasCamera } from "../viewport/canvas-camera";
import { useCameraStyle, worldTransform } from "../viewport/use-camera-style";
import CanvasDomNodeOverlay from "./CanvasDomNodeOverlay.vue";
import { sceneNodesInPaintOrder } from "./use-canvas-scene-layer-projection";

const props = defineProps<{
  spaceId?: string;
  camera: CanvasCamera;
  scene: CanvasScene;
  interactionEnabled: boolean;
  renderingEnabled: boolean;
  layoutPreviewByNodeId: ReadonlyMap<string, CanvasNodeLayoutV1>;
  dragChannel?: CanvasDragChannel | undefined;
  interactiveNodeId: string | undefined;
  visibleNodeIds: ReadonlySet<string>;
  focusNodeIds: ReadonlySet<string>;
  selectedNodeIds: ReadonlySet<string>;
  derivedOutputCountByNodeId: ReadonlyMap<string, number>;
  sourceUpdateCountByNodeId: ReadonlyMap<string, number>;
  zoom: number;
  panning?: boolean;
}>();
const world = useTemplateRef<HTMLElement>("world");
const publishSummaries = inject(SPACE_PUBLISH_SUMMARIES_KEY, undefined);
/**
 * Keeps the GPU compositor layer warm across rapid pan/zoom gestures so WKWebView does not tear
 * down and re-rasterize `#world` mid-gesture, then releases promotion once idle so HiDPI text
 * and imagery settle at native `contentsScale`.
 */
const COMPOSITE_COOLDOWN_MS = 350;
const compositing = shallowRef(Boolean(props.panning));
const releaseComposite = useTimeoutFn(
  () => {
    if (!props.panning) compositing.value = false;
  },
  COMPOSITE_COOLDOWN_MS,
  { immediate: false },
);
watch(
  () => Boolean(props.panning),
  (active) => {
    if (active) {
      releaseComposite.stop();
      compositing.value = true;
    } else {
      releaseComposite.start();
    }
  },
  { flush: "sync" },
);
onScopeDispose(releaseComposite.stop);
provide(
  canvasPreviewZoomKey,
  computed(() => props.zoom),
);
const previewPolicy = computed(() =>
  canvasPreviewPolicy(canvasDisplayZoomPercent(props.zoom), props.scene.nodes.length),
);
const visibleNodes = computed(() => sceneNodesInPaintOrder(props.scene, props.visibleNodeIds));
const highlightedNodeIds = computed(() => {
  if (!props.interactiveNodeId) return props.selectedNodeIds;
  const ids = new Set(props.selectedNodeIds);
  ids.add(props.interactiveNodeId);
  return ids;
});
function nodeOpacity(nodeId: string) {
  return canvasFocusNodeOpacity(nodeId, props.focusNodeIds, highlightedNodeIds.value);
}

/**
 * Imperative GPU-composited drag translation for DOM nodes (notes, text, websites, documents, audio):
 * subscribes directly to `dragChannel` (outside Vue reactivity) and writes `translate3d(dx, dy, 0)` +
 * `will-change: transform` onto the dedicated `[data-canvas-drag-node-id]` wrapper elements.
 * Guarantees 0 Vue VNode diffs and 0 slot/card re-renders per pointermove frame, and can never be
 * overwritten by Vue's `patchStyle` on the inner card element.
 */
const draggedElements = new Map<string, HTMLElement>();
let activeDragNodeIds: ReadonlySet<string> | undefined;

function clearDraggedElements() {
  for (const el of draggedElements.values()) {
    el.style.removeProperty("transform");
    el.style.removeProperty("will-change");
  }
  draggedElements.clear();
  activeDragNodeIds = undefined;
}

function collectDraggedElements(worldEl: HTMLElement, nodeIds: ReadonlySet<string>) {
  if (draggedElements.size > 0) clearDraggedElements();
  activeDragNodeIds = nodeIds;
  for (const nodeId of nodeIds) {
    if (!props.visibleNodeIds.has(nodeId)) continue;
    const el = worldEl.querySelector<HTMLElement>(`[data-canvas-drag-node-id="${CSS.escape(nodeId)}"]`);
    if (!el) continue;
    el.style.willChange = "transform";
    draggedElements.set(nodeId, el);
  }
}

function applyDragFrame(drag: CanvasDragTranslation | undefined) {
  if (!drag || drag.nodeIds.size === 0) {
    if (draggedElements.size > 0 || activeDragNodeIds !== undefined) clearDraggedElements();
    return;
  }
  const worldEl = world.value;
  if (!worldEl) return;
  if (activeDragNodeIds !== drag.nodeIds) collectDraggedElements(worldEl, drag.nodeIds);
  const transform = `translate3d(${drag.dx}px, ${drag.dy}px, 0)`;
  for (const el of draggedElements.values()) el.style.transform = transform;
}

function pruneDisconnectedDraggedElements() {
  for (const [nodeId, el] of draggedElements) {
    if (!el.isConnected) draggedElements.delete(nodeId);
  }
}

function ensureDraggedElement(worldEl: HTMLElement, nodeId: string): HTMLElement | undefined {
  const existing = draggedElements.get(nodeId);
  if (existing) return existing;
  const el = worldEl.querySelector<HTMLElement>(`[data-canvas-drag-node-id="${CSS.escape(nodeId)}"]`);
  if (!el) return undefined;
  el.style.willChange = "transform";
  draggedElements.set(nodeId, el);
  return el;
}

let stopObservingDrag: (() => void) | undefined;
watch(
  () => props.spaceId,
  () => clearDraggedElements(),
  { flush: "sync" },
);
watch(
  () => props.dragChannel,
  (channel) => {
    stopObservingDrag?.();
    stopObservingDrag = undefined;
    clearDraggedElements();
    if (!channel) return;
    stopObservingDrag = channel.observe(applyDragFrame);
    const current = channel.get();
    if (current) applyDragFrame(current);
  },
  { immediate: true, flush: "post" },
);

watch(
  visibleNodes,
  () => {
    const drag = props.dragChannel?.get();
    const worldEl = world.value;
    if (!drag || drag.nodeIds.size === 0 || !worldEl) return;
    pruneDisconnectedDraggedElements();
    const transform = `translate3d(${drag.dx}px, ${drag.dy}px, 0)`;
    for (const nodeId of drag.nodeIds) {
      if (!props.visibleNodeIds.has(nodeId)) continue;
      const el = ensureDraggedElement(worldEl, nodeId);
      if (el) el.style.transform = transform;
    }
  },
  { flush: "post" },
);

onScopeDispose(() => {
  stopObservingDrag?.();
  stopObservingDrag = undefined;
  clearDraggedElements();
});

useCameraStyle(
  props.camera,
  world,
  (camera) => worldTransform(camera, { compositing: compositing.value }),
  compositing,
);
</script>

<template>
  <div
    :inert="!interactionEnabled || !renderingEnabled"
    class="pointer-events-none absolute inset-0 z-[17] overflow-hidden select-none"
  >
    <!--
      Keyed by `spaceId` so switching Spaces atomically detaches the outgoing world container and
      destroys its WebKit CoreAnimation RenderLayer tile grid, preventing stale cross-Space DOM
      pixels from lingering over Konva canvases until the next pan frame.
    -->
    <div ref="world" :key="spaceId" class="absolute top-0 left-0 origin-top-left">
      <CanvasDomNodeOverlay
        v-for="sceneNode in visibleNodes"
        :key="sceneNode.node.id"
        :preview-policy="previewPolicy"
        :interactive="interactiveNodeId === sceneNode.node.id"
        :scene-node="sceneNode"
        :layout-preview-by-node-id="layoutPreviewByNodeId"
        :selected="selectedNodeIds.has(sceneNode.node.id)"
        :opacity="nodeOpacity(sceneNode.node.id)"
        :derived-outputs="derivedOutputCountByNodeId.get(sceneNode.node.id) ?? 0"
        :source-updates="sourceUpdateCountByNodeId.get(sceneNode.node.id) ?? 0"
        :published-count="publishSummaries?.summaryByNodeId.value.get(sceneNode.node.id)?.totalCount ?? 0"
        :publish-drift="
          publishSummaries?.summaryByNodeId.value.get(sceneNode.node.id)?.hasSourceDrift ?? false
        "
      >
        <template #default="content">
          <slot v-bind="content" />
        </template>
      </CanvasDomNodeOverlay>
    </div>
  </div>
</template>
