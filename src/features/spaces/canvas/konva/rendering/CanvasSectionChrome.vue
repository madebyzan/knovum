<script setup lang="ts">
import type Konva from "konva";
import { computed, shallowRef } from "vue";
import { Group as KonvaGroup, Line as KonvaLine, Rect as KonvaRect, Text as KonvaText } from "vue-konva/core";

import { SECTION_HEADER_HEIGHT, sectionDisplayBounds } from "../../../model/structure/section-dimensions";
import type { SectionDropPreview } from "../../../structure/section-drop-reparent";
import type { ProjectedSection } from "../../core/document/structure-scene";
import type { CanvasPalette } from "../../host/use-canvas-palette";
import type { SectionResizeCorner } from "../interaction/structure-gesture-preview";
import CanvasSectionCollapsedDeck from "./CanvasSectionCollapsedDeck.vue";
import CanvasSectionCollapseToggle from "./CanvasSectionCollapseToggle.vue";
import CanvasSectionContentCount from "./CanvasSectionContentCount.vue";
import CanvasSectionDropFeedback from "./CanvasSectionDropFeedback.vue";
import CanvasSectionResizeHandles from "./CanvasSectionResizeHandles.vue";

const props = defineProps<{
  interactive: boolean;
  palette: CanvasPalette;
  section: ProjectedSection;
  opacity: number;
  selected: boolean;
  dropAction: SectionDropPreview["kind"] | undefined;
  zoom: number;
}>();
const emit = defineEmits<{
  collapse: [collapsed: boolean];
  gestureEnd: [];
  pointerDown: [event: Konva.KonvaEventObject<PointerEvent>];
  rename: [];
  resizeStart: [corner: SectionResizeCorner, event: Konva.KonvaEventObject<DragEvent>];
  resizeMove: [event: Konva.KonvaEventObject<DragEvent>];
}>();
const hovered = shallowRef(false);
const displayCollapsed = computed(() => props.section.layout.collapsed && !props.section.temporarilyExpanded);
const displayBounds = computed(() => sectionDisplayBounds(props.section.bounds, displayCollapsed.value));
const width = computed(() => displayBounds.value.right - displayBounds.value.left);
const height = computed(() => displayBounds.value.bottom - displayBounds.value.top);
const countText = computed(() => String(props.section.contentCount));
const badgeWidth = computed(() => Math.max(20, countText.value.length * 7 + 12));

const sectionFill = computed(() => {
  const appearance = props.section.layout.appearance;
  if (appearance?.customFill) return appearance.customFill;
  if (appearance?.fill) return props.palette.contentFillByPreset[appearance.fill];
  return props.palette.panel;
});

function rename() {
  if (props.interactive && !props.section.locked) emit("rename");
}

function toggleCollapsed() {
  if (props.interactive) emit("collapse", !displayCollapsed.value);
}

const chromeConfig = computed(() => ({
  id: `canvas-section-chrome-${props.section.section.id}`,
  structureNodeId: props.section.section.id,
  x: props.section.bounds.left,
  y: props.section.bounds.top,
  opacity: props.opacity,
  draggable: false,
  onPointerenter: () => (hovered.value = true),
  onPointerleave: () => (hovered.value = false),
  onPointerdown: (event: Konva.KonvaEventObject<PointerEvent>) => emit("pointerDown", event),
}));
</script>

<template>
  <KonvaGroup :config="chromeConfig">
    <CanvasSectionCollapsedDeck
      v-if="displayCollapsed"
      :section="section"
      :width="width"
      :height="height"
      :section-fill="sectionFill"
      :palette="palette"
      :hovered="hovered"
      :selected="selected"
      :drop-action="dropAction"
      :zoom="zoom"
      @rename="rename"
      @toggle="toggleCollapsed"
    />
    <template v-else>
      <KonvaRect
        v-if="dropAction"
        :config="{
          width,
          height,
          fill: palette.accent,
          opacity: 0.08,
          cornerRadius: 12,
          listening: false,
        }"
      />
      <KonvaRect
        :config="{
          width,
          height: SECTION_HEADER_HEIGHT,
          fill: sectionFill,
          opacity: 0.75,
          cornerRadius: [12, 12, 0, 0],
          perfectDrawEnabled: false,
          onDblclick: rename,
        }"
      />
      <KonvaLine
        :config="{
          points: [0, SECTION_HEADER_HEIGHT, width, SECTION_HEADER_HEIGHT],
          stroke: hovered ? palette.borderStrong : palette.border,
          strokeWidth: 1 / zoom,
          opacity: 0.5,
          listening: false,
        }"
      />
      <KonvaRect
        :config="{
          width,
          height,
          stroke: selected || dropAction ? palette.accent : hovered ? palette.borderStrong : palette.border,
          strokeWidth: (selected || dropAction ? 2 : 1) / zoom,
          fillEnabled: false,
          dash:
            dropAction || section.layout.appearance?.borderStyle === 'dashed'
              ? [7 / zoom, 5 / zoom]
              : undefined,
          hitStrokeWidth: 12 / zoom,
          cornerRadius: 12,
          perfectDrawEnabled: false,
        }"
      />
      <KonvaGroup :config="{ x: 14, y: 13, listening: false }">
        <KonvaRect
          :config="{
            x: 0,
            y: 0.5,
            width: 14,
            height: 13,
            cornerRadius: 2.5,
            stroke: palette.foregroundSecondary,
            strokeWidth: 1.25,
            listening: false,
          }"
        />
        <KonvaLine
          :config="{
            points: [0.5, 4.75, 13.5, 4.75],
            stroke: palette.foregroundSecondary,
            strokeWidth: 1.15,
            listening: false,
          }"
        />
      </KonvaGroup>
      <KonvaText
        :config="{
          x: 36,
          y: 0,
          height: SECTION_HEADER_HEIGHT,
          verticalAlign: 'middle',
          width: Math.max(0, width - 36 - badgeWidth - 44),
          text: section.section.title,
          fill: palette.foreground,
          fontFamily: palette.typography.fontFamily,
          fontSize: palette.typography.labelSize,
          fontStyle: '600',
          ellipsis: true,
          wrap: 'none',
          onDblclick: rename,
        }"
      />
      <CanvasSectionContentCount
        :x="width - 36 - badgeWidth"
        :width="badgeWidth"
        :text="countText"
        :zoom="zoom"
        :palette="palette"
      />
      <CanvasSectionCollapseToggle
        :x="width - 30"
        :collapsed="false"
        :palette="palette"
        @toggle="toggleCollapsed"
      />
      <CanvasSectionResizeHandles
        v-if="selected && !section.locked"
        :interactive="interactive"
        :palette="palette"
        :section="section"
        :zoom="zoom"
        @resize-start="(corner, event) => emit('resizeStart', corner, event)"
        @resize-move="emit('resizeMove', $event)"
        @gesture-end="emit('gestureEnd')"
      />
    </template>
    <CanvasSectionDropFeedback v-if="dropAction" :action="dropAction" :palette="palette" :zoom="zoom" />
  </KonvaGroup>
</template>
