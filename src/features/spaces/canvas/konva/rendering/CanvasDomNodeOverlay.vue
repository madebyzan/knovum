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
  /** Social publish records linked to this node. */
  publishedCount?: number;
  /** Source node edited after latest publish. */
  publishDrift?: boolean;
}>();
const effectiveLayout = computed(
  () => props.layoutPreviewByNodeId.get(props.sceneNode.node.id) ?? props.sceneNode.layout,
);
const effectiveFrame = computed(() => effectiveLayout.value.frame);
const style = computed(() => {
  const { x, y, width, height, rotation } = effectiveFrame.value;
  const translate = `translate(${x}px, ${y}px)`;
  return {
    width: `${width}px`,
    height: `${height}px`,
    opacity: props.opacity,
    transform: rotation === 0 ? translate : `${translate} rotate(${rotation}deg)`,
    transformOrigin: "top left",
  };
});
</script>

<template>
  <!--
    Outer wrapper owns only stacking order + imperative GPU drag `translate3d(dx, dy, 0)` written by
    `CanvasDomOverlay`. Keeping it separate from the inner card's Vue-bound `:style` guarantees Vue's
    `patchStyle` can never overwrite an active drag transform if opacity, selection, or badges change.
  -->
  <div
    class="pointer-events-none absolute top-0 left-0 overflow-visible"
    :data-canvas-drag-node-id="sceneNode.node.id"
    :style="{ zIndex: sceneNode.paintOrder }"
  >
    <div
      class="pointer-events-none absolute top-0 left-0 overflow-visible transition-opacity duration-200 ease-standard [contain:layout_style] motion-reduce:transition-none"
      :data-canvas-node-id="sceneNode.node.id"
      :data-focus-dimmed="opacity < 1 ? '' : undefined"
      :style="style"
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
        :published-count="publishedCount ?? 0"
        :publish-drift="publishDrift ?? false"
      />
    </div>
  </div>
</template>
