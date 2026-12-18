<script setup lang="ts">
import { computed, provide, useTemplateRef } from "vue";

import { isScrollableTarget } from "../../../../../shared/dom/scrollable-target";
import { canvasOverlayCameraKey } from "../../host/canvas-overlay-camera";
import type { CanvasCamera } from "../viewport/canvas-camera";
import { useCameraStyle, worldTransform } from "../viewport/use-camera-style";

/**
 * Product surfaces attached to canvas space:
 * - Default slot (`#world`) scales with the canvas camera (frames and world-space objects).
 * - `#screen` stays in 1:1 viewport pixel space so interactive floating panels (like the generator
 *   composer) never suffer WebKit nested inverse-scale rasterization jitter while still sharing
 *   the overlay input boundary (wheel-to-stage forwarding, keyboard/context-menu isolation).
 */
const props = defineProps<{
  camera: CanvasCamera;
  renderingEnabled: boolean;
  stageContent: HTMLElement | undefined;
  panning?: boolean;
}>();
const world = useTemplateRef<HTMLElement>("world");
const compositing = computed(() => Boolean(props.panning));
useCameraStyle(
  props.camera,
  world,
  (camera) => worldTransform(camera, { compositing: compositing.value }),
  compositing,
);
provide(canvasOverlayCameraKey, {
  get: () => props.camera.get(),
  observeFrames: (observer) => {
    const stopFrames = props.camera.observeFrames(observer);
    const stopReset = props.camera.observeReset(observer);
    return () => {
      stopFrames();
      stopReset();
    };
  },
});

function forwardWheel(event: WheelEvent) {
  if (!props.stageContent || isScrollableTarget(event.target)) return;
  event.preventDefault();
  props.stageContent.dispatchEvent(new WheelEvent(event.type, event));
}
</script>

<template>
  <div
    :inert="!renderingEnabled"
    data-thumbnail-exclude
    class="pointer-events-none absolute inset-0 z-[25] overflow-hidden"
    @wheel="forwardWheel"
    @keydown.stop
    @contextmenu.stop
  >
    <div ref="world" class="absolute top-0 left-0 origin-top-left">
      <slot />
    </div>
    <slot name="screen" />
  </div>
</template>
