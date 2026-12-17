<script setup lang="ts">
import { useResizeObserver } from "@vueuse/core";
import { clamp } from "es-toolkit";
import { computed, inject, shallowRef, toRef, useTemplateRef, watch } from "vue";

import { versionedMediaSource } from "../../../../../../foundation/media/media-element-source";
import { isBrowserNativeImage } from "../../../../assets/file-presentation";
import { useImageRemovalSessionStore } from "../../../../derivation/image-removal-session-store";
import { useImageSelectionSessionStore } from "../../../../derivation/image-selection-session-store";
import {
  displayedImageRect,
  paintImageBitmap,
  type ImageCanvasSize,
} from "../../../../image-editing/canvas-image-renderer";
import { useImageCommentSessionStore } from "../../../../image-editing/comments/image-comment-session-store";
import { useImageEditSessionStore } from "../../../../image-editing/image-edit-session-store";
import { useImageSourceDimensionsStore } from "../../../../image-editing/presentation/canvas/image-source-dimensions-store";
import SpaceCanvasImageComments from "../../../../image-editing/presentation/canvas/SpaceCanvasImageComments.vue";
import SpaceCanvasImageCropOverlay from "../../../../image-editing/presentation/canvas/SpaceCanvasImageCropOverlay.vue";
import SpaceCanvasImageRemovalCursor from "../../../../image-editing/presentation/canvas/SpaceCanvasImageRemovalCursor.vue";
import SpaceCanvasImageSelectionOverlay from "../../../../image-editing/presentation/canvas/SpaceCanvasImageSelectionOverlay.vue";
import SpaceCanvasImageWorkOverlay from "../../../../image-editing/presentation/canvas/SpaceCanvasImageWorkOverlay.vue";
import { useImageRemovalStrokes } from "../../../../image-editing/presentation/canvas/use-image-removal-strokes";
import { useCanvasImageRaster } from "../../../../image-editing/use-canvas-image-raster";
import { imageEditOf, isIdentityImageEdit, type ImageEdit } from "../../../../model/media/image-edit";
import type { SpaceImagePayload } from "../../../../model/nodes/node-payload";
import { nodePayloadWork } from "../../../host/presentation/nodes/canvas-node-work";
import type { CanvasImageLoadState } from "../../../host/presentation/nodes/use-canvas-image-source";
import { useCanvasImageSource } from "../../../host/presentation/nodes/use-canvas-image-source";
import { canvasPreviewZoomKey } from "../../../konva/viewport-zoom";
import { useCanvasImageElement } from "./use-canvas-image-element";

const props = defineProps<{
  id: string;
  data: SpaceImagePayload;
  interactive: boolean;
  frameRotation: number;
}>();
const zoom = inject(canvasPreviewZoomKey)!;
const session = useImageEditSessionStore();
const selectionSession = useImageSelectionSessionStore();
const commentSession = useImageCommentSessionStore();
const dimensions = useImageSourceDimensionsStore();
const removalSession = useImageRemovalSessionStore();
const container = useTemplateRef<HTMLElement>("container");
const imageElement = useTemplateRef<HTMLImageElement>("imageElement");
const canvas = useTemplateRef<HTMLCanvasElement>("canvas");
const size = shallowRef<ImageCanvasSize>({ width: 1, height: 1, pixelRatio: 1 });
const preferFullAssetAtZoom = shallowRef(zoom.value > 1.25);
watch(
  zoom,
  (nextZoom) => {
    if (nextZoom > 1.35) preferFullAssetAtZoom.value = true;
    else if (nextZoom < 1.1) preferFullAssetAtZoom.value = false;
  },
  { flush: "sync" },
);
const source = computed(() => {
  if (!props.data.sourceRevision) return undefined;
  const isNative = props.data.assetPath && isBrowserNativeImage(props.data.fileName ?? props.data.assetPath);
  const usePreview =
    rendersImageElement.value && Boolean(props.data.previewPath) && !preferFullAssetAtZoom.value;
  const candidate = usePreview
    ? props.data.previewPath
    : isNative
      ? props.data.assetPath
      : (props.data.previewPath ?? props.data.assetPath);
  return versionedMediaSource(candidate, props.data.sourceRevision);
});
const edit = computed(() => session.previewFor(props.id) ?? imageEditOf(props.data));
const removing = computed(
  () =>
    props.interactive && removalSession.active?.nodeId === props.id && removalSession.active.mode === "mask",
);
const cropping = computed(
  () => props.interactive && session.active?.nodeId === props.id && session.active.tool === "crop",
);
const rendersImageElement = computed(
  () =>
    !removing.value &&
    !cropping.value &&
    session.active?.nodeId !== props.id &&
    isIdentityImageEdit(edit.value),
);
const imageElementState = useCanvasImageElement({
  source,
  revision: () => props.data.sourceRevision,
  enabled: rendersImageElement,
  imgElement: imageElement,
  onLoaded: (width, height) => {
    if (props.data.sourceRevision) dimensions.set(props.id, props.data.sourceRevision, width, height);
  },
  onCleared: () => dimensions.clear(props.id),
});
const canvasDecodeSource = computed(() => (rendersImageElement.value ? undefined : source.value));
const {
  image,
  naturalSize: canvasNaturalSize,
  loadState: canvasLoadState,
} = useCanvasImageSource(canvasDecodeSource, {
  onReady: (loaded) => {
    if (props.data.sourceRevision)
      dimensions.set(props.id, props.data.sourceRevision, loaded.naturalWidth, loaded.naturalHeight);
    if (!rendersImageElement.value) raster.update();
  },
  onReset: () => {
    if (!rendersImageElement.value && !source.value) dimensions.clear(props.id);
    const context = canvas.value?.getContext("2d");
    if (context && canvas.value) context.clearRect(0, 0, canvas.value.width, canvas.value.height);
  },
});
const naturalSize = computed(() =>
  rendersImageElement.value ? imageElementState.naturalSize.value : canvasNaturalSize.value,
);
const loadState = computed<CanvasImageLoadState>(() =>
  rendersImageElement.value ? imageElementState.loadState.value : canvasLoadState.value,
);
const previewEdit = computed<ImageEdit>(() =>
  cropping.value
    ? {
        ...edit.value,
        crop: { x: 0, y: 0, width: 1, height: 1 },
        rotation: 0,
        flipHorizontal: false,
        flipVertical: false,
      }
    : edit.value,
);
const imageRect = computed(() => displayedImageRect(size.value, naturalSize.value, previewEdit.value));
const removal = useImageRemovalStrokes({
  session: removalSession,
  canvas,
  size,
  rect: imageRect,
  enabled: removing,
  frameRotation: toRef(props, "frameRotation"),
  redraw: draw,
});
const quantizedPixelRatio = computed(() => {
  const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
  const maxRatio = clamp(Math.ceil(dpr * 2), 2, 4);
  return clamp(Math.round(dpr * zoom.value * 4) / 4, 0.25, maxRatio);
});
useResizeObserver(container, ([entry]) => {
  const box = entry?.contentRect;
  if (!box) return;
  size.value = { width: box.width, height: box.height, pixelRatio: quantizedPixelRatio.value };
  if (!rendersImageElement.value) raster.update();
});
const raster = useCanvasImageRaster({
  image,
  size: () => size.value,
  edit: () => previewEdit.value,
  ready: () => loadState.value === "ready" && !rendersImageElement.value,
  active: () => session.active?.nodeId === props.id,
  paint: draw,
});
watch(source, () => raster.clear());
watch(rendersImageElement, (usesElement) => (usesElement ? raster.clear() : raster.update()), {
  flush: "post",
});
watch(previewEdit, () => !rendersImageElement.value && raster.update(), { deep: true });
watch(quantizedPixelRatio, (nextRatio) => {
  if (rendersImageElement.value || size.value.pixelRatio === nextRatio) return;
  size.value = { ...size.value, pixelRatio: nextRatio };
  raster.update();
});
function draw() {
  const context = canvas.value?.getContext("2d");
  const bitmap = raster.bitmap.value;
  if (!context || !bitmap) return;
  paintImageBitmap(context, bitmap);
  const rect = imageRect.value;
  if (!rect) return;
  removal.drawOverlay(context, rect, bitmap.width / size.value.width, removalSession.active?.strokes ?? []);
}
watch(() => (removalSession.active?.nodeId === props.id ? removalSession.active.strokes : undefined), draw);
const imagePainted = computed(() =>
  rendersImageElement.value
    ? loadState.value === "ready"
    : loadState.value === "ready" && Boolean(raster.bitmap.value) && !raster.error.value,
);
const selectionOverlayActive = computed(() => selectionSession.active?.nodeId === props.id);
const commentsOverlayActive = computed(
  () =>
    !cropping.value &&
    !removing.value &&
    ((props.interactive && commentSession.activeNodeId === props.id) ||
      (props.data.comments?.length ?? 0) > 0),
);
const workOverlayActive = computed(
  () =>
    loadState.value !== "ready" ||
    !imagePainted.value ||
    Boolean(raster.error.value) ||
    nodePayloadWork(props.data)?.surface === "content" ||
    (session.applying && session.active?.nodeId === props.id),
);
</script>

<template>
  <div ref="container" class="relative min-h-0 w-full flex-1">
    <img
      v-if="rendersImageElement && source"
      ref="imageElement"
      :src="source"
      :alt="data.title"
      draggable="false"
      decoding="async"
      class="pointer-events-none absolute inset-0 size-full object-contain"
      :class="[
        !imageElementState.instantReveal.value &&
          'transition-opacity duration-180 ease-out motion-reduce:transition-none',
        imagePainted ? 'opacity-100' : 'opacity-0',
      ]"
      @load="imageElementState.handleLoad"
      @error="imageElementState.handleError"
    />
    <canvas
      v-else
      ref="canvas"
      class="absolute inset-0 size-full transition-opacity duration-180 ease-out motion-reduce:transition-none"
      :class="[
        removing ? 'nodrag pointer-events-auto cursor-none touch-none' : 'pointer-events-none',
        imagePainted ? 'opacity-100' : 'opacity-0',
      ]"
      :aria-label="data.title"
      @pointerdown.stop="removal.begin"
      @pointermove.stop="removal.move"
      @pointerenter="removal.move"
      @pointerleave="removal.leave"
      @pointerup.stop.prevent="removal.commit"
      @pointercancel.stop="
        removal.cancel($event);
        draw();
      "
    />
    <SpaceCanvasImageSelectionOverlay
      v-if="imageRect && selectionOverlayActive"
      :id="id"
      :rect="imageRect"
      :frame-rotation="frameRotation"
    />
    <SpaceCanvasImageWorkOverlay
      v-if="workOverlayActive"
      :id="id"
      :data="data"
      :load-state="loadState"
      :raster-ready="imagePainted"
      :raster-error="Boolean(raster.error.value)"
      :image-rect="imageRect"
    />
    <SpaceCanvasImageRemovalCursor
      v-if="removing && imageRect"
      v-bind="removal.cursor.value ? { position: removal.cursor.value } : {}"
      :rect="imageRect"
      :diameter="removalSession.brushDiameter"
    />
    <SpaceCanvasImageCropOverlay
      v-if="cropping && imageRect"
      :crop="edit.crop"
      :image-rect="imageRect"
      :frame-rotation="frameRotation"
      v-bind="session.cropAspectRatio === undefined ? {} : { lockedAspect: session.cropAspectRatio }"
      @update="(crop) => session.update({ crop })"
    />
    <SpaceCanvasImageComments
      v-if="imageRect && commentsOverlayActive"
      :id="id"
      :data="data"
      :image-rect="imageRect"
      :interactive="interactive"
      :frame-rotation="frameRotation"
    />
  </div>
</template>
