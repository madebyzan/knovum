<script setup lang="ts">
import type Konva from "konva";
import { computed, nextTick, useTemplateRef, watch } from "vue";
import { Transformer as KonvaTransformer } from "vue-konva/core";
import type { VueKonvaRef } from "vue-konva/core";
// oxlint-disable-next-line import/no-unassigned-import
import "konva/lib/shapes/Transformer";

import { canvasChromeMetrics, showsSelectionResizeHandles } from "../../core/canvas-chrome-metrics";
import type { CanvasNodeFrame } from "../../core/schema/document";
import type { CanvasPalette } from "../../host/use-canvas-palette";
import { captureCanvasNodeRefs } from "../interaction/canvas-node-access";
import type { CanvasSnapGuide } from "../interaction/canvas-snapping";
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
const resizeHandlesVisible = computed(() => showsSelectionResizeHandles(props.selectedFrames, props.zoom));
const enabledResizeAnchors = computed(() => {
  return props.interactive && resizeHandlesVisible.value ? canvasResizeAnchors(props.policy.resizeMode) : [];
});
const borderEnabled = computed(
  () =>
    props.policy.nodeIds.length > 1 ||
    props.policy.resizeMode === "width-and-proportional" ||
    !showsNodeContent(props.zoom) ||
    !resizeHandlesVisible.value,
);
const selectedFrameGeometry = computed(() =>
  props.selectedFrames.flatMap(({ x, y, width, height, rotation }) => [x, y, width, height, rotation]),
);

watch(
  [
    () => props.policy.nodeIds.join("\u0000"),
    () => props.stage,
    selectedFrameGeometry,
    () => enabledResizeAnchors.value.join("\u0000"),
    () => props.policy.resizeMode,
  ],
  async () => {
    await nextTick();
    const instance = transformer.value?.getNode();
    if (!instance) return;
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
  <KonvaTransformer
    ref="transformer"
    :config="{
      rotateEnabled: false,
      visible,
      listening: interactive && visible,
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
