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
  dragOffset?: { x: number; y: number } | undefined;
  selected: boolean;
  opacity: number;
  /** Outputs derived from this node; selecting it draws their lineage instead. */
  derivedOutputs: number;
  /** Sources changed since this node was kept. */
  sourceUpdates: number;
}>();
const effectiveLayout = computed(
  () => props.layoutPreviewByNodeId.get(props.sceneNode.node.id) ?? props.sceneNode.layout,
);
const effectiveFrame = computed(() => effectiveLayout.value.frame);
const style = computed(() => {
  const dragging = props.dragOffset !== undefined;
  const x = effectiveFrame.value.x + (props.dragOffset?.x ?? 0);
  const y = effectiveFrame.value.y + (props.dragOffset?.y ?? 0);
  const translate = dragging ? `translate3d(${x}px, ${y}px, 0)` : `translate(${x}px, ${y}px)`;
  return {
    width: `${effectiveFrame.value.width}px`,
    height: `${effectiveFrame.value.height}px`,
    zIndex: props.sceneNode.paintOrder,
    opacity: props.opacity,
    willChange: dragging ? "transform" : undefined,
    transform:
      effectiveFrame.value.rotation === 0
        ? translate
        : `${translate} rotate(${effectiveFrame.value.rotation}deg)`,
    transformOrigin: "top left",
  };
});
</script>

<template>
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
    />
  </div>
</template>
