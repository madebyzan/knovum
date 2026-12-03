<script setup lang="ts">
import { provide, useTemplateRef } from "vue";

import { isScrollableTarget } from "../../../../../foundation/dom/scrollable-target";
import { canvasOverlayCameraKey } from "../../contracts/canvas-overlay-camera";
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
}>();
const world = useTemplateRef<HTMLElement>("world");
useCameraStyle(props.camera, world, worldTransform);
provide(canvasOverlayCameraKey, {
  get: () => props.camera.get(),
  observeFrames: (observer) => props.camera.observeFrames(observer),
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
    <div ref="world" class="absolute top-0 left-0 origin-top-left will-change-transform">
      <slot />
    </div>
    <slot name="screen" />
  </div>
</template>
