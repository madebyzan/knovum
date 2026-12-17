<script setup lang="ts">
import { useKeyModifier } from "@vueuse/core";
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
import type { CanvasResizeSnapIndex } from "../interaction/resize-snap-geometry";
import {
  createCanvasResizeSnapIndex,
  resizeSnapCoordinate,
  resizeSnapGuides,
  type CanvasResizeSnapFeedback,
} from "../interaction/resize-snap-guides";
import { showsNodeContent } from "../scene/content-legibility";
import { canvasResizeAnchors, isProportionalResizeAnchor } from "../selection/canvas-resize-anchors";
import { constrainSelectionTransform } from "../selection/selection-transform-geometry";
import type { CanvasSelectionTransformPolicy } from "../selection/selection-transform-policy";

const EMPTY_RESIZE_SNAP: CanvasResizeSnapFeedback = { guides: [], anchors: [] };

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
  resizeSnap: [feedback: CanvasResizeSnapFeedback];
  transform: [proportionalAnchor?: string];
  transformEnd: [];
  transformStart: [];
}>();
const transformer = useTemplateRef<VueKonvaRef<Konva.Transformer>>("transformer");
const metrics = computed(() => canvasChromeMetrics(props.zoom).transformer);
const metaPressed = useKeyModifier("Meta");
const controlPressed = useKeyModifier("Control");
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
function unionFrameBounds(frames: readonly CanvasNodeFrame[]) {
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (const frame of frames) {
    const b = canvasFrameBounds(frame);
    left = Math.min(left, b.left);
    top = Math.min(top, b.top);
    right = Math.max(right, b.right);
    bottom = Math.max(bottom, b.bottom);
  }
  return { left, top, right, bottom };
}

const multiSelectionBox = computed(() => {
  if (!isMultiSelection.value) return undefined;
  const bounds = unionFrameBounds(props.selectedFrames);
  return {
    x: bounds.left,
    y: bounds.top,
    width: Math.max(0, bounds.right - bounds.left),
    height: Math.max(0, bounds.bottom - bounds.top),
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

function activeMovingBounds() {
  const node = transformer.value?.getNode()?.nodes()[0];
  if (!node) return undefined;
  const rect = node.getClientRect({ relativeTo: props.stage });
  return {
    left: rect.x,
    top: rect.y,
    right: rect.x + rect.width,
    bottom: rect.y + rect.height,
    centerX: rect.x + rect.width / 2,
    centerY: rect.y + rect.height / 2,
    width: rect.width,
    height: rect.height,
  };
}

const snapAnchor: NonNullable<Konva.TransformerConfig["anchorDragBoundFunc"]> = (_, next) => {
  const activeAnchor = transformer.value?.getNode()?.getActiveAnchor();
  if (!activeAnchor || !resizeSnapIndex) return next;
  if (metaPressed.value || controlPressed.value) {
    delete resizeSnapIndex.lock.x;
    delete resizeSnapIndex.lock.y;
    emit("resizeSnap", EMPTY_RESIZE_SNAP);
    return next;
  }
  const transform = props.stage.getAbsoluteTransform();
  const inverseTransform = transform.copy().invert();
  const movingBounds = activeMovingBounds();
  const proportional = isProportionalResizeAnchor(props.policy.resizeMode, activeAnchor);
  const shared = {
    activeAnchor,
    index: resizeSnapIndex,
    inverseTransform,
    movingBounds,
    proportional,
    transform,
    zoom: props.zoom,
  };
  const x = resizeSnapCoordinate({ ...shared, axis: "x", value: next.x });
  const y = resizeSnapCoordinate({ ...shared, axis: "y", value: next.y });
  const snapped = { x: x ?? next.x, y: y ?? next.y };
  const result = resizeSnapGuides({ ...shared, snapped, x, y });
  emit("resizeSnap", result);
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
  const proportionalAnchor = isProportionalResizeAnchor(props.policy.resizeMode, activeAnchorOrUndefined())
    ? activeResizeAnchor
    : undefined;
  emit("transform", proportionalAnchor);
}

function activeAnchorOrUndefined() {
  return activeResizeAnchor;
}

function finishTransform() {
  activeResizeAnchor = undefined;
  resizeSnapIndex = undefined;
  applyResizeAnchorVisibility();
  emit("resizeSnap", EMPTY_RESIZE_SNAP);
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
