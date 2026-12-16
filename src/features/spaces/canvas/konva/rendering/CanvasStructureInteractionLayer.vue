<script setup lang="ts">
import type Konva from "konva";
import { computed, watch, useTemplateRef } from "vue";
import { Layer as KonvaLayer } from "vue-konva/core";
import type { VueKonvaRef } from "vue-konva/core";

import type { SectionDropPreview } from "../../../structure/section-drop-reparent";
import type { ProjectedGroup, ProjectedSection } from "../../core/document/structure-scene";
import type { CanvasPalette } from "../../host/use-canvas-palette";
import type { CanvasDragTranslation } from "../interaction/drag-translation";
import type { GroupHandleTransform } from "../interaction/group-handle-transform";
import type { SectionResizeCorner } from "../interaction/structure-gesture-preview";
import { canvasFocusSectionOpacity } from "../scene/focus-dimming";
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
  dragTranslation?: CanvasDragTranslation | undefined;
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
function translateBounds<T extends { left: number; top: number; right: number; bottom: number }>(
  bounds: T,
  dx: number,
  dy: number,
): T {
  return {
    ...bounds,
    left: bounds.left + dx,
    top: bounds.top + dy,
    right: bounds.right + dx,
    bottom: bounds.bottom + dy,
  };
}
const effectiveSections = computed(() => {
  const drag = props.dragTranslation;
  if (!drag || (drag.dx === 0 && drag.dy === 0)) return props.sections;
  const translated: ProjectedSection[] = [];
  for (const section of props.sections) {
    translated.push(
      drag.structureNodeIds.has(section.section.id)
        ? { ...section, bounds: translateBounds(section.bounds, drag.dx, drag.dy) }
        : section,
    );
  }
  return translated;
});
const selectedGroups = computed(() => {
  const drag = props.dragTranslation;
  const matching = props.groups.filter((entry) => entry.visible && props.selectedIds.has(entry.group.id));
  if (!drag || (drag.dx === 0 && drag.dy === 0)) return matching;
  const translated: ProjectedGroup[] = [];
  for (const entry of matching) {
    translated.push(
      drag.structureNodeIds.has(entry.group.id)
        ? { ...entry, bounds: translateBounds(entry.bounds, drag.dx, drag.dy) }
        : entry,
    );
  }
  return translated;
});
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

let hadMovingSections = false;
let hadMovingGroups = false;
watch([sectionLayer, groupLayer], syncLayerOrder, { flush: "post" });
watch(
  () => props.dragTranslation,
  (drag) => {
    const hasMovingSections = Boolean(
      drag && props.sections.some((section) => drag.structureNodeIds.has(section.section.id)),
    );
    if (hasMovingSections || hadMovingSections) {
      sectionLayer.value?.getNode().drawScene();
    }
    hadMovingSections = hasMovingSections;

    const hasMovingGroups = Boolean(
      drag && selectedGroups.value.some((group) => drag.structureNodeIds.has(group.group.id)),
    );
    if (hasMovingGroups || hadMovingGroups) {
      groupLayer.value?.getNode().drawScene();
    }
    hadMovingGroups = hasMovingGroups;
  },
  { flush: "post" },
);
</script>

<template>
  <KonvaLayer v-if="effectiveSections.length" ref="sectionLayer" :config="SECTION_INTERACTION_LAYER_CONFIG">
    <CanvasSectionChrome
      v-for="section in effectiveSections"
      :key="section.section.id"
      :interactive="interactive"
      :palette="palette"
      :section="section"
      :opacity="canvasFocusSectionOpacity(section.section.id, focusActive, litSectionIds)"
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
  </KonvaLayer>
  <KonvaLayer v-if="selectedGroups.length" ref="groupLayer" :config="GROUP_INTERACTION_LAYER_CONFIG">
    <CanvasGroupChrome
      v-for="group in selectedGroups"
      :key="group.group.id"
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
  </KonvaLayer>
</template>
