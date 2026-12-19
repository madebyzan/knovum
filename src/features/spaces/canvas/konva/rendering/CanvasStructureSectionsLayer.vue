<script setup lang="ts">
import type Konva from "konva";
import { onScopeDispose, useTemplateRef, watch } from "vue";
import { Group as KonvaGroup, Rect as KonvaRect, type VueKonvaRef } from "vue-konva/core";

import { SECTION_HEADER_HEIGHT } from "../../../model/structure/section-dimensions";
import type { ProjectedSection } from "../../core/document/structure-scene";
import type { CanvasPalette } from "../../host/use-canvas-palette";
import type { CanvasDragChannel, CanvasDragTranslation } from "../interaction/drag-translation";
import { canvasFocusSectionOpacity } from "../scene/focus-dimming";
import { KonvaCanvasLayer } from "./canvas-render-layer";
import CanvasSectionBackgroundImage from "./CanvasSectionBackgroundImage.vue";

const props = defineProps<{
  palette: CanvasPalette;
  sections: readonly ProjectedSection[];
  dragChannel?: CanvasDragChannel | undefined;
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

function syncSectionBackgroundOffsets(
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

let stopObservingDrag: (() => void) | undefined;
watch(
  () => props.dragChannel,
  (channel) => {
    stopObservingDrag?.();
    stopObservingDrag = undefined;
    syncSectionBackgroundOffsets(sectionBackgroundLayer.value?.getNode(), undefined);
    if (!channel) return;
    stopObservingDrag = channel.observe((drag) =>
      syncSectionBackgroundOffsets(sectionBackgroundLayer.value?.getNode(), drag),
    );
    const current = channel.get();
    if (current) syncSectionBackgroundOffsets(sectionBackgroundLayer.value?.getNode(), current);
  },
  { immediate: true, flush: "post" },
);

watch(
  () => props.sections,
  () => {
    const current = props.dragChannel?.get();
    if (current) syncSectionBackgroundOffsets(sectionBackgroundLayer.value?.getNode(), current);
  },
  { flush: "post" },
);

onScopeDispose(() => {
  stopObservingDrag?.();
  stopObservingDrag = undefined;
});
</script>

<template>
  <KonvaCanvasLayer
    v-if="sections.length"
    ref="sectionBackgroundLayer"
    :config="{ id: 'canvas-section-background-layer', listening: false }"
  >
    <KonvaGroup
      v-for="section in sections"
      :key="section.section.id"
      :config="{ name: 'canvas-section-bg', structureId: section.section.id, listening: false }"
    >
      <KonvaRect
        :config="{
          id: `canvas-section-background-${section.section.id}`,
          x: section.bounds.left,
          y: section.bounds.top,
          width: section.bounds.right - section.bounds.left,
          height:
            section.layout.collapsed && !section.temporarilyExpanded
              ? SECTION_HEADER_HEIGHT
              : section.bounds.bottom - section.bounds.top,
          fill: fill(section),
          opacity:
            0.22 *
            canvasFocusSectionOpacity(section.section.id, focusActive ? 'focused' : 'idle', litSectionIds),
          cornerRadius: 12,
          listening: false,
          perfectDrawEnabled: false,
        }"
      />
      <CanvasSectionBackgroundImage
        v-if="section.layout.appearance?.background"
        :section="section"
        :path="section.layout.appearance.background"
        @error="emit('error', $event)"
      />
    </KonvaGroup>
  </KonvaCanvasLayer>
</template>
