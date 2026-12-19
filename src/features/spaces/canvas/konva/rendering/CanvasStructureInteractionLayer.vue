<script setup lang="ts">
import type Konva from "konva";
import { computed, onScopeDispose, useTemplateRef, watch } from "vue";
import { Group as KonvaGroup, type VueKonvaRef } from "vue-konva/core";

import type { SectionDropPreview } from "../../../structure/section-drop-reparent";
import type { ProjectedGroup, ProjectedSection } from "../../core/document/structure-scene";
import type { CanvasPalette } from "../../host/use-canvas-palette";
import type { CanvasDragChannel, CanvasDragTranslation } from "../interaction/drag-translation";
import type { GroupHandleTransform } from "../interaction/group-handle-transform";
import type { SectionResizeCorner } from "../interaction/structure-gesture-preview";
import { canvasFocusSectionOpacity } from "../scene/focus-dimming";
import { KonvaCanvasLayer } from "./canvas-render-layer";
import CanvasGroupChrome from "./CanvasGroupChrome.vue";
import CanvasSectionChrome from "./CanvasSectionChrome.vue";

const SECTION_INTERACTION_LAYER_CONFIG = {
  id: "canvas-section-interaction-layer",
  listening: true,
} as const;
const GROUP_INTERACTION_LAYER_CONFIG = {
  id: "canvas-group-interaction-layer",
  listening: true,
} as const;

const props = defineProps<{
  groups: readonly ProjectedGroup[];
  interactive: boolean;
  selectionChromeVisible: boolean;
  groupTransformEnabled: boolean;
  palette: CanvasPalette;
  sections: readonly ProjectedSection[];
  dragChannel?: CanvasDragChannel | undefined;
  focusActive: boolean;
  litSectionIds: ReadonlySet<string>;
  selectedIds: ReadonlySet<string>;
  dropPreview: SectionDropPreview | undefined;
  zoom: number;
}>();
const emit = defineEmits<{
  collapse: [structureNodeId: string, collapsed: boolean];
  enterGroup: [structureNodeId: string];
  gestureEnd: [];
  rename: [structureNodeId: string];
  resizeStart: [
    structureNodeId: string,
    corner: SectionResizeCorner,
    event: Konva.KonvaEventObject<DragEvent>,
  ];
  resizeMove: [event: Konva.KonvaEventObject<DragEvent>];
  pointerDown: [structureNodeId: string, event: Konva.KonvaEventObject<PointerEvent>];
  transformStart: [structureNodeId: string, event: Konva.KonvaEventObject<DragEvent>];
  transform: [transform: GroupHandleTransform];
}>();

const selectedGroups = computed(() =>
  props.groups.filter((entry) => entry.visible && props.selectedIds.has(entry.group.id)),
);
const sectionLayer = useTemplateRef<VueKonvaRef<Konva.Layer>>("sectionLayer");
const groupLayer = useTemplateRef<VueKonvaRef<Konva.Layer>>("groupLayer");

function syncLayerOrder() {
  const sectionCanvas = sectionLayer.value?.getNode().getNativeCanvasElement();
  const groupCanvas = groupLayer.value?.getNode().getNativeCanvasElement();
  if (sectionCanvas) sectionCanvas.style.zIndex = "15";
  if (groupCanvas) {
    groupCanvas.style.zIndex = "16";
    groupCanvas.dataset.thumbnailExclude = "";
  }
}

function syncStructureLayerDragOffsets(
  layer: Konva.Layer | undefined,
  drag: CanvasDragTranslation | undefined,
) {
  if (!layer) return;
  let dirty = false;
  for (const child of layer.getChildren()) {
    const id = (child as Konva.Node).getAttr("structureId") as string | undefined;
    const moving = Boolean(drag && id && drag.structureNodeIds.has(id));
    const x = moving ? drag!.dx : 0;
    const y = moving ? drag!.dy : 0;
    if (child.x() === x && child.y() === y) continue;
    child.position({ x, y });
    dirty = true;
  }
  if (dirty) layer.drawScene();
}

function applyDragFrame(drag: CanvasDragTranslation | undefined) {
  syncStructureLayerDragOffsets(sectionLayer.value?.getNode(), drag);
  syncStructureLayerDragOffsets(groupLayer.value?.getNode(), drag);
}

let stopObservingDrag: (() => void) | undefined;
watch([sectionLayer, groupLayer], syncLayerOrder, { flush: "post" });
watch(
  () => props.dragChannel,
  (channel) => {
    stopObservingDrag?.();
    stopObservingDrag = undefined;
    applyDragFrame(undefined);
    if (!channel) return;
    stopObservingDrag = channel.observe(applyDragFrame);
    const current = channel.get();
    if (current) applyDragFrame(current);
  },
  { immediate: true, flush: "post" },
);
watch(
  [() => props.sections, selectedGroups, () => props.dropPreview],
  () => {
    const current = props.dragChannel?.get();
    if (current) applyDragFrame(current);
    // Explicitly flush sectionLayer because `konvaGlobal.autoDrawEnabled` is false during drag
    // and stationary sections still need `dropPreview` accent highlights and badges to paint.
    sectionLayer.value?.getNode().drawScene();
  },
  { flush: "post" },
);
onScopeDispose(() => {
  stopObservingDrag?.();
  stopObservingDrag = undefined;
});
</script>

<template>
  <KonvaCanvasLayer v-if="sections.length" ref="sectionLayer" :config="SECTION_INTERACTION_LAYER_CONFIG">
    <KonvaGroup
      v-for="section in sections"
      :key="section.section.id"
      :config="{ name: 'canvas-section-chrome-wrap', structureId: section.section.id }"
    >
      <CanvasSectionChrome
        :interactive="interactive"
        :palette="palette"
        :section="section"
        :opacity="
          canvasFocusSectionOpacity(section.section.id, focusActive ? 'focused' : 'idle', litSectionIds)
        "
        :selected="selectionChromeVisible && selectedIds.has(section.section.id)"
        :drop-action="dropPreview?.sectionId === section.section.id ? dropPreview.kind : undefined"
        :zoom="zoom"
        @collapse="emit('collapse', section.section.id, $event)"
        @gesture-end="emit('gestureEnd')"
        @rename="emit('rename', section.section.id)"
        @resize-start="(corner, event) => emit('resizeStart', section.section.id, corner, event)"
        @resize-move="emit('resizeMove', $event)"
        @pointer-down="emit('pointerDown', section.section.id, $event)"
      />
    </KonvaGroup>
  </KonvaCanvasLayer>
  <KonvaCanvasLayer v-if="selectedGroups.length" ref="groupLayer" :config="GROUP_INTERACTION_LAYER_CONFIG">
    <KonvaGroup
      v-for="group in selectedGroups"
      :key="group.group.id"
      :config="{ name: 'canvas-group-chrome-wrap', structureId: group.group.id }"
    >
      <CanvasGroupChrome
        :group="group"
        :interactive="interactive"
        :handles-visible="selectionChromeVisible && groupTransformEnabled"
        :palette="palette"
        :zoom="zoom"
        @enter="emit('enterGroup', group.group.id)"
        @gesture-end="emit('gestureEnd')"
        @rename="emit('rename', group.group.id)"
        @pointer-down="emit('pointerDown', group.group.id, $event)"
        @transform-start="emit('transformStart', group.group.id, $event)"
        @transform="emit('transform', $event)"
      />
    </KonvaGroup>
  </KonvaCanvasLayer>
</template>
