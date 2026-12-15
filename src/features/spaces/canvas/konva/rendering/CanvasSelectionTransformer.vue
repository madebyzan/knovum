<script setup lang="ts">
import type Konva from "konva";
import { computed, nextTick, useTemplateRef, watch } from "vue";
import { Rect as KonvaRect, Transformer as KonvaTransformer } from "vue-konva/core";
import type { VueKonvaRef } from "vue-konva/core";
// oxlint-disable-next-line import/no-unassigned-import
import "konva/lib/shapes/Rect";
// oxlint-disable-next-line import/no-unassigned-import
import "konva/lib/shapes/Transformer";

import { canvasChromeMetrics, showsSelectionResizeHandles } from "../../core/canvas-chrome-metrics";
import { canvasFrameBounds } from "../../core/canvas-snap-geometry";
import type { CanvasNodeFrame } from "../../core/schema/document";
import type { CanvasPalette } from "../../host/use-canvas-palette";
import { captureCanvasNodeRefs } from "../interaction/canvas-node-access";
import type { CanvasSnapGuide } from "../interaction/canvas-snapping";
import type { CanvasDragTranslation } from "../interaction/drag-translation";
import {
  createCanvasResizeSnapIndex,
  resizeSnapCoordinate,
  resizeSnapGuides,
  type CanvasResizeSnapIndex,
} from "../interaction/resize-snap-guides";
import { showsNodeContent } from "../scene/content-legibility";
import { canvasResizeAnchors, isProportionalResizeAnchor } from "../selection/canvas-resize-anchors";
import { constrainSelectionTransform } from "../selection/selection-transform-geometry";
import type { CanvasSelectionTransformPolicy } from "../selection/selection-transform-policy";

const props = defineProps<{
  interactive: boolean;
  palette: CanvasPalette;
  policy: CanvasSelectionTransformPolicy;
  selectedFrames: readonly CanvasNodeFrame[];
  snapFrames: readonly CanvasNodeFrame[];
  dragTranslation?: CanvasDragTranslation | undefined;
  stage: Konva.Stage;
  visible: boolean;
  zoom: number;
}>();
const emit = defineEmits<{
  resizeSnap: [guides: readonly CanvasSnapGuide[]];
  transform: [proportionalAnchor?: string];
  transformEnd: [];
  transformStart: [];
}>();
const transformer = useTemplateRef<VueKonvaRef<Konva.Transformer>>("transformer");
const metrics = computed(() => canvasChromeMetrics(props.zoom).transformer);
let activeResizeAnchor: string | undefined;
let resizeSnapIndex: CanvasResizeSnapIndex | undefined;
const isMultiSelection = computed(() => props.selectedFrames.length > 1);
const resizeHandlesVisible = computed(
  () => !isMultiSelection.value && showsSelectionResizeHandles(props.selectedFrames, props.zoom),
);
const enabledResizeAnchors = computed(() => {
  return props.interactive && resizeHandlesVisible.value ? canvasResizeAnchors(props.policy.resizeMode) : [];
});
const borderEnabled = computed(
  () =>
    !isMultiSelection.value &&
    (props.policy.resizeMode === "width-and-proportional" ||
      !showsNodeContent(props.zoom) ||
      !resizeHandlesVisible.value),
);
const singleFrameGeometry = computed(() => {
  if (props.selectedFrames.length !== 1) return "";
  const { x, y, width, height, rotation } = props.selectedFrames[0]!;
  return `${x},${y},${width},${height},${rotation}`;
});
/**
 * O(1) union bounding box for multi-selection (Figma pattern): renders a single Konva.Rect
 * instead of mounting N Vue proxy nodes and attaching all N to Konva.Transformer.
 */
const multiSelectionBox = computed(() => {
  if (!isMultiSelection.value) return undefined;
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (const frame of props.selectedFrames) {
    const b = canvasFrameBounds(frame);
    if (b.left < left) left = b.left;
    if (b.top < top) top = b.top;
    if (b.right > right) right = b.right;
    if (b.bottom > bottom) bottom = b.bottom;
  }
  const dx = props.dragTranslation?.dx ?? 0;
  const dy = props.dragTranslation?.dy ?? 0;
  return {
    x: left + dx,
    y: top + dy,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  };
});

watch(
  [
    () => (isMultiSelection.value ? "" : (props.policy.nodeIds[0] ?? "")),
    isMultiSelection,
    () => props.stage,
    singleFrameGeometry,
    () => enabledResizeAnchors.value.join("\u0000"),
    () => props.policy.resizeMode,
  ],
  async () => {
    await nextTick();
    const instance = transformer.value?.getNode();
    if (!instance) return;
    if (isMultiSelection.value || props.policy.nodeIds.length !== 1) {
      instance.nodes([]);
      instance.resizeEnabled(false);
      instance.enabledAnchors([]);
      instance.forceUpdate();
      return;
    }
    instance.nodes([...captureCanvasNodeRefs(props.stage, props.policy.nodeIds).values()]);
    instance.resizeEnabled(
      props.interactive && resizeHandlesVisible.value && props.policy.resizeMode !== "fixed",
    );
    instance.keepRatio(props.policy.resizeMode === "proportional" && !props.policy.contentAspect);
    instance.enabledAnchors(enabledResizeAnchors.value);
    instance.forceUpdate();
  },
  { immediate: true },
);

const constrainResize: NonNullable<Konva.TransformerConfig["boundBoxFunc"]> = (current, next) => {
  return constrainSelectionTransform(current, next, {
    activeAnchor: transformer.value?.getNode()?.getActiveAnchor() ?? null,
    policy: props.policy,
    stageScale: props.stage.getAbsoluteScale(),
  });
};

const snapAnchor: NonNullable<Konva.TransformerConfig["anchorDragBoundFunc"]> = (_, next) => {
  const activeAnchor = transformer.value?.getNode()?.getActiveAnchor();
  if (!activeAnchor || !resizeSnapIndex) return next;
  const transform = props.stage.getAbsoluteTransform();
  const x = resizeSnapCoordinate({
    activeAnchor,
    axis: "x",
    index: resizeSnapIndex,
    value: next.x,
  });
  const y = resizeSnapCoordinate({
    activeAnchor,
    axis: "y",
    index: resizeSnapIndex,
    value: next.y,
  });
  const snapped = { x: x ?? next.x, y: y ?? next.y };
  emit("resizeSnap", resizeSnapGuides({ index: resizeSnapIndex, snapped, transform, x, y }));
  return snapped;
};

const styleResizeAnchor: NonNullable<Konva.TransformerConfig["anchorStyleFunc"]> = (anchor) => {
  anchor.hitStrokeWidth(metrics.value.hitStrokeWidth);
  anchor.visible(isResizeAnchorVisible(anchor));
};
function isResizeAnchorVisible(anchor: Konva.Node) {
  const enabled = enabledResizeAnchors.value.some((name) => anchor.hasName(name));
  return enabled && (activeResizeAnchor === undefined || anchor.hasName(activeResizeAnchor));
}

function applyResizeAnchorVisibility() {
  const instance = transformer.value?.getNode();
  if (!instance) return;
  for (const anchor of instance.find("._anchor")) {
    anchor.visible(isResizeAnchorVisible(anchor));
  }
  instance.getLayer()?.batchDraw();
}

function beginTransform() {
  activeResizeAnchor = transformer.value?.getNode()?.getActiveAnchor() ?? undefined;
  resizeSnapIndex = createCanvasResizeSnapIndex(props.snapFrames, props.stage.getAbsoluteTransform());
  applyResizeAnchorVisibility();
  emit("transformStart");
}

function updateTransform() {
  activeResizeAnchor ??= transformer.value?.getNode()?.getActiveAnchor() ?? undefined;
  const proportionalAnchor = isProportionalResizeAnchor(props.policy.resizeMode, activeResizeAnchor)
    ? activeResizeAnchor
    : undefined;
  emit("transform", proportionalAnchor);
}

function finishTransform() {
  activeResizeAnchor = undefined;
  resizeSnapIndex = undefined;
  applyResizeAnchorVisibility();
  emit("resizeSnap", []);
  emit("transformEnd");
}
</script>

<template>
  <KonvaRect
    v-if="multiSelectionBox && visible"
    :config="{
      x: multiSelectionBox.x,
      y: multiSelectionBox.y,
      width: multiSelectionBox.width,
      height: multiSelectionBox.height,
      stroke: palette.accent,
      strokeWidth: metrics.borderStrokeWidth,
      strokeScaleEnabled: false,
      listening: false,
      perfectDrawEnabled: false,
    }"
  />
  <KonvaTransformer
    ref="transformer"
    :config="{
      rotateEnabled: false,
      visible: visible && !isMultiSelection,
      listening: interactive && visible && !isMultiSelection,
      flipEnabled: false,
      borderEnabled,
      borderStroke: palette.accent,
      borderStrokeWidth: metrics.borderStrokeWidth,
      anchorFill: palette.accent,
      anchorStroke: palette.panel,
      anchorStrokeWidth: metrics.anchorStrokeWidth,
      anchorSize: metrics.anchorSize,
      anchorCornerRadius: metrics.anchorCornerRadius,
      anchorStyleFunc: styleResizeAnchor,
      padding: 0,
      boundBoxFunc: constrainResize,
      anchorDragBoundFunc: snapAnchor,
      onTransformstart: beginTransform,
      onTransform: updateTransform,
      onTransformend: finishTransform,
    }"
  />
</template>
