<script setup lang="ts">
import type Konva from "konva";
import { computed, onScopeDispose, shallowRef } from "vue";
import { useI18n } from "vue-i18n";
import {
  Arrow as KonvaArrow,
  Group as KonvaGroup,
  Rect as KonvaRect,
  Text as KonvaText,
} from "vue-konva/core";
// oxlint-disable-next-line import/no-unassigned-import
import "konva/lib/shapes/Arrow";
// oxlint-disable-next-line import/no-unassigned-import
import "konva/lib/shapes/Rect";
// oxlint-disable-next-line import/no-unassigned-import
import "konva/lib/shapes/Text";

import { canvasChromeMetrics, showsRelationLabel } from "../../core/canvas-chrome-metrics";
import type { CanvasPalette } from "../../host/use-canvas-palette";
import type { CanvasSceneRelation } from "../scene/canvas-scene";
import { canvasRelationArrowheads, measureRelationLabelWidth } from "./connector-presentation";

const LABEL_FONT_SIZE = 11;
const LABEL_PADDING_X = 6;
const LABEL_HEIGHT = 18;

const props = defineProps<{
  sourceRelation: CanvasSceneRelation;
  palette: CanvasPalette;
  relationPreviewById: ReadonlyMap<string, CanvasSceneRelation>;
  opacity: number;
  selected: boolean;
  zoom: number;
}>();
const emit = defineEmits<{ pointerDown: [relationIds: readonly string[], event: PointerEvent] }>();
const { t } = useI18n();
const hovered = shallowRef(false);
let stageContainer: HTMLDivElement | undefined;
const metrics = computed(() => canvasChromeMetrics(props.zoom).relation);
const relation = computed(
  () => props.relationPreviewById.get(props.sourceRelation.id) ?? props.sourceRelation,
);
const relationIds = computed(() => relation.value.relations.map(({ id }) => id));
const label = computed(() => {
  const kind = t(`spaces.knowledge.relations.kinds.${relation.value.label}`);
  const count = relation.value.relations.length;
  return count > 1 ? `${kind} ×${count}` : kind;
});
const labelWidth = computed(
  () =>
    measureRelationLabelWidth(label.value, props.palette.typography.fontFamily, LABEL_FONT_SIZE) +
    LABEL_PADDING_X * 2,
);
const labelVisible = computed(() =>
  showsRelationLabel({
    points: relation.value.points,
    labelWidth: labelWidth.value,
    zoom: props.zoom,
    active: props.selected || hovered.value,
  }),
);

function setHovered(next: boolean, event?: Konva.KonvaEventObject<PointerEvent>) {
  hovered.value = next;
  const container = event?.target.getStage()?.container() ?? stageContainer;
  if (container) {
    stageContainer = container;
    container.style.cursor = next ? "pointer" : "";
  }
}

function handlePointerEnter(event: Konva.KonvaEventObject<PointerEvent>) {
  setHovered(true, event);
}

function handlePointerLeave(event: Konva.KonvaEventObject<PointerEvent>) {
  setHovered(false, event);
}

onScopeDispose(() => {
  if (hovered.value && stageContainer) stageContainer.style.cursor = "";
});

function select(event: Konva.KonvaEventObject<PointerEvent>) {
  event.cancelBubble = true;
  emit("pointerDown", relationIds.value, event.evt);
}
</script>

<template>
  <KonvaArrow
    :config="{
      name: 'canvas-relation-arrow',
      relationId: sourceRelation.id,
      points: relation.points,
      relationIds,
      bezier: true,
      stroke: palette.relationByColor[relation.color],
      fill: palette.relationByColor[relation.color],
      strokeWidth: selected ? metrics.selectedStrokeWidth : metrics.strokeWidth,
      pointerLength: metrics.pointerLength,
      pointerWidth: metrics.pointerWidth,
      lineCap: 'round',
      lineJoin: 'round',
      pointerAtBeginning: canvasRelationArrowheads(relation).source,
      pointerAtEnding: canvasRelationArrowheads(relation).target,
      hitStrokeWidth: metrics.hitStrokeWidth,
      opacity: hovered ? 1 : opacity,
      onPointerenter: handlePointerEnter,
      onPointerleave: handlePointerLeave,
      onPointerdown: select,
    }"
  />
  <KonvaGroup
    v-if="labelVisible"
    :config="{
      name: 'canvas-relation-label',
      relationId: sourceRelation.id,
      ...relation.midpoint,
      opacity: hovered ? 1 : opacity,
      listening: false,
      perfectDrawEnabled: false,
    }"
  >
    <KonvaRect
      :config="{
        x: -labelWidth / 2 / zoom,
        y: -LABEL_HEIGHT / 2 / zoom,
        width: labelWidth / zoom,
        height: LABEL_HEIGHT / zoom,
        fill: palette.panel,
        stroke: selected ? palette.relationByColor[relation.color] : palette.border,
        strokeWidth: (selected ? 1.25 : 0.75) / zoom,
        cornerRadius: 4 / zoom,
      }"
    />
    <KonvaText
      :config="{
        x: -labelWidth / 2 / zoom,
        y: -LABEL_HEIGHT / 2 / zoom,
        width: labelWidth / zoom,
        height: LABEL_HEIGHT / zoom,
        text: label,
        align: 'center',
        verticalAlign: 'middle',
        fontSize: LABEL_FONT_SIZE / zoom,
        fontFamily: palette.typography.fontFamily,
        fill: palette.relationByColor[relation.color],
      }"
    />
  </KonvaGroup>
</template>
