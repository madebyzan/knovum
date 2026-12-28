<script setup lang="ts">
import { computed } from "vue";
import { Group as KonvaGroup, Line as KonvaLine, Rect as KonvaRect, Text as KonvaText } from "vue-konva/core";

import type { SectionDropPreview } from "../../../structure/section-drop-reparent";
import type { ProjectedSection } from "../../core/document/structure-scene";
import type { CanvasPalette } from "../../host/use-canvas-palette";
import CanvasSectionCollapseToggle from "./CanvasSectionCollapseToggle.vue";
import CanvasSectionContentCount from "./CanvasSectionContentCount.vue";
import CanvasSectionFolioPreview, { type CollapsedDeckFolioPreview } from "./CanvasSectionFolioPreview.vue";

const props = defineProps<{
  section: ProjectedSection;
  width: number;
  height: number;
  sectionFill: string;
  palette: CanvasPalette;
  hovered: boolean;
  selected: boolean;
  dropAction: SectionDropPreview["kind"] | undefined;
  zoom: number;
}>();

const emit = defineEmits<{
  rename: [];
  toggle: [];
}>();

const POCKET_TOP = 14;
const COVER_TOP = 54;

const countText = computed(() => String(props.section.contentCount));
const badgeWidth = computed(() => Math.max(22, countText.value.length * 7 + 12));

const previewCards = computed<CollapsedDeckFolioPreview[]>(() => {
  const nodes = props.section.previewNodes.slice(0, 3);
  if (nodes.length === 0) return [];
  const cx = props.width / 2;
  if (nodes.length === 1) {
    return [{ node: nodes[0]!, x: cx - 48, y: 4, width: 96, height: 66, rotation: -1.0, opacity: 1 }];
  }
  if (nodes.length === 2) {
    return [
      { node: nodes[0]!, x: cx - 82, y: 8, width: 92, height: 64, rotation: -4.2, opacity: 0.97 },
      { node: nodes[1]!, x: cx - 10, y: 4, width: 92, height: 64, rotation: 3.0, opacity: 1 },
    ];
  }
  // Center card paints last so it sits cleanly in front of the left and right fanned shoulders.
  return [
    { node: nodes[1]!, x: cx - 108, y: 11, width: 92, height: 64, rotation: -5.2, opacity: 0.95 },
    { node: nodes[2]!, x: cx + 16, y: 10, width: 92, height: 64, rotation: 4.6, opacity: 0.97 },
    { node: nodes[0]!, x: cx - 46, y: 2, width: 92, height: 66, rotation: -0.5, opacity: 1 },
  ];
});
</script>

<template>
  <!-- Recessed back slipcase shell anchoring the real fanned cards into one tactile archival folio. -->
  <KonvaRect
    :config="{
      x: 0,
      y: POCKET_TOP,
      width,
      height: height - POCKET_TOP,
      fill: palette.canvas,
      cornerRadius: 12,
      shadowColor: 'rgba(15, 23, 42, 0.065)',
      shadowBlur: 18,
      shadowOffsetY: 5,
      shadowForStrokeEnabled: false,
      perfectDrawEnabled: false,
    }"
  />
  <KonvaRect
    :config="{
      x: 0,
      y: POCKET_TOP,
      width,
      height: height - POCKET_TOP,
      fill: sectionFill,
      opacity: 0.42,
      cornerRadius: 12,
      listening: false,
      perfectDrawEnabled: false,
    }"
  />

  <!-- Quiet empty slot cue when a collapsed Section has no cards yet. -->
  <KonvaRect
    v-if="previewCards.length === 0"
    :config="{
      x: 16,
      y: POCKET_TOP + 10,
      width: Math.max(0, width - 32),
      height: 20,
      stroke: palette.border,
      strokeWidth: 1 / zoom,
      dash: [4 / zoom, 3 / zoom],
      cornerRadius: 5,
      listening: false,
      perfectDrawEnabled: false,
    }"
  />

  <!-- Fanned miniature cards showing real member imagery, titles, and content snippets. -->
  <CanvasSectionFolioPreview
    v-for="card in previewCards"
    :key="card.node.id"
    :card="card"
    :palette="palette"
    :zoom="zoom"
  />

  <!-- Tactile front folio cover overlapping the bottom edge of the fanned cards. -->
  <KonvaRect
    :config="{
      x: 0,
      y: COVER_TOP,
      width,
      height: height - COVER_TOP,
      fill: sectionFill,
      cornerRadius: [9, 9, 12, 12],
      shadowColor: 'rgba(15, 23, 42, 0.07)',
      shadowBlur: 10,
      shadowOffsetY: -2,
      shadowForStrokeEnabled: false,
      perfectDrawEnabled: false,
      onDblclick: () => emit('rename'),
    }"
  />
  <KonvaLine
    :config="{
      points: [9, COVER_TOP, width - 9, COVER_TOP],
      stroke: palette.border,
      strokeWidth: 1 / zoom,
      opacity: 0.72,
      listening: false,
    }"
  />

  <KonvaRect
    v-if="dropAction"
    :config="{
      x: 0,
      y: POCKET_TOP,
      width,
      height: height - POCKET_TOP,
      fill: palette.accent,
      opacity: 0.08,
      cornerRadius: 12,
      listening: false,
    }"
  />
  <KonvaRect
    :config="{
      x: 0,
      y: POCKET_TOP,
      width,
      height: height - POCKET_TOP,
      stroke: selected || dropAction ? palette.accent : hovered ? palette.borderStrong : palette.border,
      strokeWidth: (selected || dropAction ? 2 : 1) / zoom,
      fillEnabled: false,
      dash:
        dropAction || section.layout.appearance?.borderStyle === 'dashed' ? [7 / zoom, 5 / zoom] : undefined,
      hitStrokeWidth: 12 / zoom,
      cornerRadius: 12,
      perfectDrawEnabled: false,
    }"
  />

  <KonvaText
    :config="{
      x: 14,
      y: COVER_TOP + 11,
      width: Math.max(0, width - 28),
      height: 22,
      verticalAlign: 'middle',
      text: section.section.title,
      fill: palette.foreground,
      fontFamily: palette.typography.fontFamily,
      fontSize: palette.typography.labelSize,
      fontStyle: '600',
      ellipsis: true,
      wrap: 'none',
      onDblclick: () => emit('rename'),
    }"
  />

  <!-- Bottom metadata row: stacked-layers glyph + tabular count on left, disclosure button on right. -->
  <KonvaGroup :config="{ x: 14, y: COVER_TOP + 42, listening: false }">
    <KonvaRect
      :config="{
        x: 0,
        y: 0.5,
        width: 12,
        height: 7,
        cornerRadius: 2,
        stroke: hovered || selected ? palette.foreground : palette.foregroundSecondary,
        strokeWidth: 1.2,
      }"
    />
    <KonvaLine
      :config="{
        points: [1.5, 10, 10.5, 10],
        stroke: palette.foregroundSecondary,
        strokeWidth: 1.15,
        lineCap: 'round',
        opacity: 0.8,
      }"
    />
    <KonvaLine
      :config="{
        points: [3.2, 12.2, 8.8, 12.2],
        stroke: palette.foregroundSecondary,
        strokeWidth: 1.1,
        lineCap: 'round',
        opacity: 0.5,
      }"
    />
  </KonvaGroup>
  <CanvasSectionContentCount
    :x="32"
    :y="COVER_TOP + 38"
    :width="badgeWidth"
    :text="countText"
    collapsed
    :zoom="zoom"
    :palette="palette"
  />
  <CanvasSectionCollapseToggle
    :x="width - 34"
    :y="COVER_TOP + 37"
    collapsed
    :palette="palette"
    @toggle="emit('toggle')"
  />
</template>
