<script setup lang="ts">
import { computed } from "vue";

import type { CanvasPreviewPolicy } from "../../core/preview-policy";
import type { CanvasNodeLayoutV1 } from "../../core/schema/document";
import type { CanvasSceneNode } from "../scene/canvas-scene";
import CanvasNodeBadges from "./CanvasNodeBadges.vue";

const props = defineProps<{
  previewPolicy: CanvasPreviewPolicy;
  interactive: boolean;
  sceneNode: CanvasSceneNode;
  layoutPreviewByNodeId: ReadonlyMap<string, CanvasNodeLayoutV1>;
  selected: boolean;
  opacity: number;
  /** Outputs derived from this node; selecting it draws their lineage instead. */
  derivedOutputs: number;
  /** Sources changed since this node was kept. */
  sourceUpdates: number;
  /** External records linked to this node. */
  externalCount?: number;
  /** Source node edited after latest linked external record. */
  externalDrift?: boolean;
}>();
const effectiveLayout = computed(
  () => props.layoutPreviewByNodeId.get(props.sceneNode.node.id) ?? props.sceneNode.layout,
);
const effectiveFrame = computed(() => effectiveLayout.value.frame);
const outerStyle = computed(() => {
  const { x, y, width, height } = effectiveFrame.value;
  return {
    zIndex: props.sceneNode.paintOrder,
    left: `${x}px`,
    top: `${y}px`,
    width: `${width}px`,
    height: `${height}px`,
  };
});
const innerStyle = computed(() => {
  const { rotation } = effectiveFrame.value;
  return {
    opacity: props.opacity,
    ...(rotation === 0 ? {} : { transform: `rotate(${rotation}deg)`, transformOrigin: "top left" }),
  };
});
</script>

<template>
  <!--
    Outer wrapper owns real world geometry (`left`/`top`/`width`/`height`) + stacking order, leaving
    `transform` and `will-change` exclusively to `CanvasDomOverlay`'s imperative GPU drag channel.
    Keeping concrete layout dimensions on the unmounted root (and avoiding a nested `translate()`
    RenderLayer on unrotated cards) ensures macOS WKWebView invalidates the card's exact visual
    bounds on unmount (Section collapse, delete, or culling) with zero stale tile ghosts.
  -->
  <div
    class="pointer-events-none absolute overflow-visible"
    :data-canvas-drag-node-id="sceneNode.node.id"
    :style="outerStyle"
  >
    <div
      class="pointer-events-none relative size-full overflow-visible transition-opacity duration-200 ease-standard [contain:style] motion-reduce:transition-none"
      :data-canvas-node-id="sceneNode.node.id"
      :data-focus-dimmed="opacity < 1 ? '' : undefined"
      :style="innerStyle"
    >
      <slot
        :layout="effectiveLayout"
        :node="sceneNode.node"
        :preview-policy="previewPolicy"
        :interactive="interactive"
        :selected="selected"
      />
      <CanvasNodeBadges
        v-if="!interactive"
        :node-width="effectiveFrame.width"
        :source-updates="sourceUpdates"
        :derived-outputs="selected ? 0 : derivedOutputs"
        :external-count="externalCount ?? 0"
        :external-drift="externalDrift ?? false"
      />
    </div>
  </div>
</template>
