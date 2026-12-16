<script setup lang="ts">
import type Konva from "konva";
import { useTemplateRef, watch } from "vue";
import { Layer as KonvaLayer, Rect as KonvaRect, type VueKonvaRef } from "vue-konva/core";

import { SECTION_HEADER_HEIGHT } from "../../../model/structure/section-metrics";
import type { ProjectedSection } from "../../core/document/structure-scene";
import type { CanvasPalette } from "../../host/use-canvas-palette";
import type { CanvasDragTranslation } from "../interaction/drag-translation";
import { canvasFocusSectionOpacity } from "../scene/focus-dimming";
import CanvasSectionBackgroundImage from "./CanvasSectionBackgroundImage.vue";

const props = defineProps<{
  palette: CanvasPalette;
  sections: readonly ProjectedSection[];
  dragTranslation?: CanvasDragTranslation | undefined;
  focusActive: boolean;
  litSectionIds: ReadonlySet<string>;
}>();

const emit = defineEmits<{ error: [error: Error] }>();

function fill(section: ProjectedSection) {
  const appearance = section.layout.appearance;
  if (appearance?.customFill) return appearance.customFill;
  if (appearance?.fill) return props.palette.contentFillByPreset[appearance.fill];
  return props.palette.panel;
}

const sectionBackgroundLayer = useTemplateRef<VueKonvaRef<Konva.Layer>>("sectionBackgroundLayer");
let hadMovingSections = false;
watch(
  () => props.dragTranslation,
  (drag) => {
    const hasMoving = Boolean(
      drag && props.sections.some((section) => drag.structureNodeIds.has(section.section.id)),
    );
    if (hasMoving || hadMovingSections) {
      sectionBackgroundLayer.value?.getNode().drawScene();
    }
    hadMovingSections = hasMoving;
  },
  { flush: "post" },
);

function dragOffsetFor(sectionId: string) {
  const drag = props.dragTranslation;
  return drag && drag.structureNodeIds.has(sectionId) ? { x: drag.dx, y: drag.dy } : undefined;
}
</script>

<template>
  <KonvaLayer
    v-if="sections.length"
    ref="sectionBackgroundLayer"
    :config="{ id: 'canvas-section-background-layer', listening: false }"
  >
    <template v-for="section in sections" :key="section.section.id">
      <KonvaRect
        :config="{
          id: `canvas-section-background-${section.section.id}`,
          x: section.bounds.left + (dragOffsetFor(section.section.id)?.x ?? 0),
          y: section.bounds.top + (dragOffsetFor(section.section.id)?.y ?? 0),
          width: section.bounds.right - section.bounds.left,
          height:
            section.layout.collapsed && !section.temporarilyExpanded
              ? SECTION_HEADER_HEIGHT
              : section.bounds.bottom - section.bounds.top,
          fill: fill(section),
          opacity: 0.22 * canvasFocusSectionOpacity(section.section.id, focusActive, litSectionIds),
          cornerRadius: 12,
          listening: false,
          perfectDrawEnabled: false,
        }"
      />
      <CanvasSectionBackgroundImage
        v-if="section.layout.appearance?.background"
        :section="section"
        :drag-offset="dragOffsetFor(section.section.id)"
        :path="section.layout.appearance.background"
        @error="emit('error', $event)"
      />
    </template>
  </KonvaLayer>
</template>
