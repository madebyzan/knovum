<script setup lang="ts">
import { useTimeoutFn } from "@vueuse/core";
import { computed, onScopeDispose, provide, shallowRef, useTemplateRef, watch } from "vue";

import { canvasDisplayZoomPercent } from "../../core/canvas-zoom";
import { canvasPreviewPolicy } from "../../core/preview-policy";
import type { CanvasNodeLayoutV1 } from "../../core/schema/document";
import type { CanvasDragTranslation } from "../interaction/drag-translation";
import type { CanvasScene } from "../scene/canvas-scene";
import { canvasFocusNodeOpacity } from "../scene/focus-dimming";
import { canvasPreviewZoomKey } from "../viewport-zoom";
import type { CanvasCamera } from "../viewport/canvas-camera";
import { useCameraStyle, worldTransform } from "../viewport/use-camera-style";
import CanvasDomNodeOverlay from "./CanvasDomNodeOverlay.vue";
import { sceneNodesInPaintOrder } from "./use-canvas-scene-layer-projection";

const props = defineProps<{
  camera: CanvasCamera;
  scene: CanvasScene;
  interactionEnabled: boolean;
  renderingEnabled: boolean;
  layoutPreviewByNodeId: ReadonlyMap<string, CanvasNodeLayoutV1>;
  dragTranslation?: CanvasDragTranslation | undefined;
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
/**
 * Keeps the GPU compositor layer warm across rapid back-to-back drags so WKWebView does not tear
 * down and re-rasterize `#world` on every mouse-up, then releases promotion once idle so HiDPI
 * text and imagery settle at native `contentsScale`.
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
watch(
  () => props.zoom,
  () => {
    if (!props.panning) {
      releaseComposite.stop();
      compositing.value = false;
    }
  },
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
const sceneNodeById = computed(() => {
  const map = new Map<string, CanvasScene["nodes"][number]>();
  for (const sceneNode of props.scene.nodes) map.set(sceneNode.node.id, sceneNode);
  return map;
});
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
 * Imperative GPU-composited drag translation for DOM nodes (websites, documents, notes, audio, video):
 * writes `translate3d` + `will-change: transform` directly onto the actively dragged `[data-canvas-node-id]`
 * elements in a sync watcher instead of binding `dragTranslation` into the `v-for` template.
 * Guarantees 0 Vue VNode diffs and 0 slot/card re-renders per pointermove frame, matching Konva's
 * image-drag fluidity while releasing GPU promotion on drop so HiDPI text stays crisp at rest.
 */
const draggedElements = new Map<string, HTMLElement>();
let activeDragNodeIds: ReadonlySet<string> | undefined;

function baseTransformFor(nodeId: string): string | undefined {
  const layout = props.layoutPreviewByNodeId.get(nodeId) ?? sceneNodeById.value.get(nodeId)?.layout;
  if (!layout) return undefined;
  const { x, y, rotation } = layout.frame;
  const translate = `translate(${x}px, ${y}px)`;
  return rotation === 0 ? translate : `${translate} rotate(${rotation}deg)`;
}

function clearDraggedElements() {
  for (const [nodeId, el] of draggedElements) {
    const base = baseTransformFor(nodeId);
    if (base !== undefined) el.style.transform = base;
    el.style.removeProperty("will-change");
  }
  draggedElements.clear();
  activeDragNodeIds = undefined;
}

function collectDraggedElements(worldEl: HTMLElement, nodeIds: ReadonlySet<string>) {
  if (draggedElements.size > 0) clearDraggedElements();
  activeDragNodeIds = nodeIds;
  for (const nodeId of nodeIds) {
    const el = worldEl.querySelector<HTMLElement>(`[data-canvas-node-id="${CSS.escape(nodeId)}"]`);
    if (!el) continue;
    el.style.willChange = "transform";
    draggedElements.set(nodeId, el);
  }
}

function applyDraggedTransform(nodeId: string, el: HTMLElement, dx: number, dy: number) {
  const layout = props.layoutPreviewByNodeId.get(nodeId) ?? sceneNodeById.value.get(nodeId)?.layout;
  if (!layout) return;
  const { x, y, rotation } = layout.frame;
  const translate = `translate3d(${x + dx}px, ${y + dy}px, 0)`;
  el.style.transform = rotation === 0 ? translate : `${translate} rotate(${rotation}deg)`;
}

watch(
  () => props.dragTranslation,
  (drag) => {
    if (!drag || drag.nodeIds.size === 0) {
      if (draggedElements.size > 0) clearDraggedElements();
      return;
    }
    const worldEl = world.value;
    if (!worldEl) return;
    if (activeDragNodeIds !== drag.nodeIds) collectDraggedElements(worldEl, drag.nodeIds);
    for (const [nodeId, el] of draggedElements) applyDraggedTransform(nodeId, el, drag.dx, drag.dy);
  },
  { flush: "sync" },
);

watch(
  visibleNodes,
  () => {
    const drag = props.dragTranslation;
    const worldEl = world.value;
    if (!drag || drag.nodeIds.size === 0 || !worldEl) return;
    for (const [nodeId, el] of draggedElements) {
      if (!el.isConnected) draggedElements.delete(nodeId);
    }
    for (const nodeId of drag.nodeIds) {
      let el = draggedElements.get(nodeId);
      if (!el) {
        el = worldEl.querySelector<HTMLElement>(`[data-canvas-node-id="${CSS.escape(nodeId)}"]`) ?? undefined;
        if (!el) continue;
        el.style.willChange = "transform";
        draggedElements.set(nodeId, el);
      }
      applyDraggedTransform(nodeId, el, drag.dx, drag.dy);
    }
  },
  { flush: "post" },
);

onScopeDispose(clearDraggedElements);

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
      The world transform is written from the camera frame so panning never re-renders a node card.
      Deliberately omit `will-change-transform`: on macOS WKWebView, promoting a `scale(zoom)`
      ancestor with `will-change: transform` freezes its CoreAnimation `contentsScale` at 1x and
      bilinear-stretches high-DPI PDF covers, captured screenshots, and card text when zoomed in.
    -->
    <div ref="world" class="absolute top-0 left-0 origin-top-left">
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
      >
        <template #default="content">
          <slot v-bind="content" />
        </template>
      </CanvasDomNodeOverlay>
    </div>
  </div>
</template>
