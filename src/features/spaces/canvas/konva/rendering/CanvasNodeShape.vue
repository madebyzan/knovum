<script setup lang="ts">
import type Konva from "konva";
import { computed } from "vue";
import { Group as KonvaGroup, Rect as KonvaRect } from "vue-konva/core";
// oxlint-disable-next-line import/no-unassigned-import
import "konva/lib/shapes/Rect";

import type { CanvasPalette } from "../../host/use-canvas-palette";
import type { CanvasSceneNode } from "../scene/canvas-scene";

const props = defineProps<{
  interactive: boolean;
  sceneNode: CanvasSceneNode;
  dragOffset?: { x: number; y: number } | undefined;
  palette: CanvasPalette;
}>();
const emit = defineEmits<{
  activate: [nodeId: string];
  pointerDown: [nodeId: string, event: Konva.KonvaEventObject<PointerEvent>];
}>();

const frame = computed(() => props.sceneNode.layout.frame);
const groupConfig = computed(() => ({
  id: `canvas-node-${props.sceneNode.node.id}`,
  name: "canvas-node",
  nodeId: props.sceneNode.node.id,
  x: frame.value.x + (props.dragOffset?.x ?? 0),
  y: frame.value.y + (props.dragOffset?.y ?? 0),
  rotation: frame.value.rotation,
  draggable: false,
  onDblclick: activate,
  onPointerdown: pressNode,
}));

function activate() {
  if (props.interactive) emit("activate", props.sceneNode.node.id);
}

function pressNode(event: Konva.KonvaEventObject<PointerEvent>) {
  emit("pointerDown", props.sceneNode.node.id, event);
}
</script>

<template>
  <KonvaGroup :config="groupConfig">
    <KonvaRect
      :config="{
        width: frame.width,
        height: frame.height,
        fill: 'transparent',
        cornerRadius: 10,
        perfectDrawEnabled: false,
      }"
    />
  </KonvaGroup>
</template>
