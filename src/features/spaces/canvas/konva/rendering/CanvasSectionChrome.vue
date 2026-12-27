<script setup lang="ts">
import type Konva from "konva";
import { computed, shallowRef } from "vue";
import { Group as KonvaGroup, Line as KonvaLine, Rect as KonvaRect, Text as KonvaText } from "vue-konva/core";

import { SECTION_HEADER_HEIGHT } from "../../../model/structure/section-dimensions";
import type { SectionDropPreview } from "../../../structure/section-drop-reparent";
import type { ProjectedSection } from "../../core/document/structure-scene";
import type { CanvasPalette } from "../../host/use-canvas-palette";
import type { SectionResizeCorner } from "../interaction/structure-gesture-preview";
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
const width = computed(() => props.section.bounds.right - props.section.bounds.left);
const height = computed(() => props.section.bounds.bottom - props.section.bounds.top);
const displayCollapsed = computed(() => props.section.layout.collapsed && !props.section.temporarilyExpanded);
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
    <!-- Stacked folio deck lips tucked beneath a collapsed Section so folded content reads as
         a tactile stack of cards rather than a flat empty strip (strictly visual; bounds stay 40px). -->
    <KonvaRect
      v-if="displayCollapsed && section.contentCount >= 3 && width > 64"
      :config="{
        x: 20,
        y: SECTION_HEADER_HEIGHT - 12,
        width: width - 40,
        height: 21,
        fill: sectionFill,
        opacity: 0.78,
        stroke: palette.border,
        strokeWidth: 1 / zoom,
        cornerRadius: [0, 0, 9, 9],
        shadowColor: 'rgba(15, 23, 42, 0.06)',
        shadowBlur: 10,
        shadowOffsetY: 3,
        listening: false,
        perfectDrawEnabled: false,
      }"
    />
    <KonvaRect
      v-if="displayCollapsed && section.contentCount >= 1 && width > 40"
      :config="{
        x: 10,
        y: SECTION_HEADER_HEIGHT - 12,
        width: width - 20,
        height: 16.5,
        fill: sectionFill,
        opacity: 0.94,
        stroke: palette.border,
        strokeWidth: 1 / zoom,
        cornerRadius: [0, 0, 10, 10],
        shadowColor: 'rgba(15, 23, 42, 0.07)',
        shadowBlur: 8,
        shadowOffsetY: 2,
        listening: false,
        perfectDrawEnabled: false,
      }"
    />
    <KonvaRect
      v-if="dropAction"
      :config="{
        width,
        height: displayCollapsed ? SECTION_HEADER_HEIGHT : height,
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
        opacity: displayCollapsed ? 1 : 0.75,
        cornerRadius: displayCollapsed ? 11 : [12, 12, 0, 0],
        shadowEnabled: displayCollapsed,
        shadowColor: 'rgba(15, 23, 42, 0.08)',
        shadowBlur: 14,
        shadowOffsetY: 3,
        perfectDrawEnabled: false,
        onDblclick: rename,
      }"
    />
    <KonvaLine
      v-if="!displayCollapsed"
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
        height: displayCollapsed ? SECTION_HEADER_HEIGHT : height,
        stroke: selected || dropAction ? palette.accent : hovered ? palette.borderStrong : palette.border,
        strokeWidth: (selected || dropAction ? 2 : 1) / zoom,
        fillEnabled: false,
        dash:
          dropAction || section.layout.appearance?.borderStyle === 'dashed'
            ? [7 / zoom, 5 / zoom]
            : undefined,
        hitStrokeWidth: 12 / zoom,
        cornerRadius: displayCollapsed ? 11 : 12,
        perfectDrawEnabled: false,
      }"
    />
    <CanvasSectionDropFeedback v-if="dropAction" :action="dropAction" :palette="palette" :zoom="zoom" />
    <KonvaGroup :config="{ x: 14, y: 13, listening: false }">
      <template v-if="displayCollapsed">
        <KonvaRect
          :config="{
            x: 0,
            y: 0.5,
            width: 14,
            height: 8,
            cornerRadius: 2.5,
            stroke: hovered || selected ? palette.foreground : palette.foregroundSecondary,
            strokeWidth: 1.25,
            listening: false,
          }"
        />
        <KonvaLine
          :config="{
            points: [2, 11.25, 12, 11.25],
            stroke: palette.foregroundSecondary,
            strokeWidth: 1.2,
            lineCap: 'round',
            opacity: 0.85,
            listening: false,
          }"
        />
        <KonvaLine
          :config="{
            points: [4, 13.75, 10, 13.75],
            stroke: palette.foregroundSecondary,
            strokeWidth: 1.15,
            lineCap: 'round',
            opacity: 0.55,
            listening: false,
          }"
        />
      </template>
      <template v-else>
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
      </template>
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
      :collapsed="displayCollapsed"
      :zoom="zoom"
      :palette="palette"
    />
    <CanvasSectionCollapseToggle
      :x="width - 30"
      :collapsed="displayCollapsed"
      :palette="palette"
      @toggle="toggleCollapsed"
    />
    <template v-if="selected && !section.locked && !displayCollapsed">
      <CanvasSectionResizeHandles
        :interactive="interactive"
        :palette="palette"
        :section="section"
        :zoom="zoom"
        @resize-start="(corner, event) => emit('resizeStart', corner, event)"
        @resize-move="emit('resizeMove', $event)"
        @gesture-end="emit('gestureEnd')"
      />
    </template>
  </KonvaGroup>
</template>
