<script setup lang="ts">
import { computed, useId } from "vue";

import {
  computeSpatialTetherGeometry,
  type SpatialTetherGeometry,
} from "../../model/reading/reader-spatial-tether";
import { getCanvasEditorSession } from "../../session/canvas/editor-session";
import { activeSpatialTether } from "../spatial-tether-session";

const props = defineProps<{
  stageRoot: HTMLElement | null;
  canvasHost: HTMLElement | null;
  enabled: boolean;
}>();

const editorSession = getCanvasEditorSession();
const gradientId = `spatial-tether-grad-${useId()}`;

const geometry = computed<SpatialTetherGeometry | undefined>(() => {
  if (!props.enabled) return undefined;
  const anchor = activeSpatialTether.value;
  const editor = editorSession.activeEditor.value;
  // Touch reactive viewport so panning/zooming keeps the Bezier endpoint locked to the canvas node.
  const viewport = editorSession.viewport.value;
  if (!anchor || !editor || !viewport || !props.stageRoot || !props.canvasHost) return undefined;

  const targetLayout = editor.getDocument().nodes.find((entry) => entry.nodeId === anchor.targetNodeId);
  if (!targetLayout) return undefined;

  const stageRect = props.stageRoot.getBoundingClientRect();
  const canvasRect = props.canvasHost.getBoundingClientRect();
  if (stageRect.width <= 0 || stageRect.height <= 0 || canvasRect.width <= 0 || canvasRect.height <= 0) {
    return undefined;
  }

  const canvasLocal = editor.canvasToViewportPoint({
    x: targetLayout.frame.x,
    y: targetLayout.frame.y + targetLayout.frame.height / 2,
  });

  return computeSpatialTetherGeometry({
    origin: {
      x: anchor.originClientX - stageRect.left,
      y: anchor.originClientY - stageRect.top,
    },
    target: {
      x: canvasRect.left - stageRect.left + canvasLocal.x,
      y: canvasRect.top - stageRect.top + canvasLocal.y,
    },
    canvasBounds: {
      x: canvasRect.left - stageRect.left,
      y: canvasRect.top - stageRect.top,
      width: canvasRect.width,
      height: canvasRect.height,
    },
  });
});
</script>

<template>
  <Transition
    enter-active-class="transition-opacity duration-150 ease-out"
    enter-from-class="opacity-0"
    enter-to-class="opacity-100"
    leave-active-class="transition-opacity duration-120 ease-in"
    leave-from-class="opacity-100"
    leave-to-class="opacity-0"
  >
    <svg
      v-if="geometry"
      aria-hidden="true"
      data-spatial-tether
      class="pointer-events-none absolute inset-0 z-30 size-full overflow-visible"
    >
      <defs>
        <linearGradient
          :id="gradientId"
          gradientUnits="userSpaceOnUse"
          :x1="geometry.originX"
          :y1="geometry.originY"
          :x2="geometry.targetX"
          :y2="geometry.targetY"
        >
          <stop offset="0%" stop-color="var(--color-surface-accent)" stop-opacity="0.45" />
          <stop offset="45%" stop-color="var(--color-surface-accent)" stop-opacity="0.88" />
          <stop
            offset="100%"
            stop-color="var(--color-surface-accent)"
            :stop-opacity="geometry.targetWithinViewport ? '0.92' : '0.18'"
          />
        </linearGradient>
      </defs>

      <path
        :d="geometry.svgPath"
        fill="none"
        :stroke="`url(#${gradientId})`"
        stroke-width="1.5"
        stroke-linecap="round"
      />

      <circle
        :cx="geometry.originX"
        :cy="geometry.originY"
        r="2.5"
        fill="var(--color-surface-accent)"
        fill-opacity="0.7"
      />

      <g v-if="geometry.targetWithinViewport">
        <circle
          :cx="geometry.targetX"
          :cy="geometry.targetY"
          r="6"
          fill="var(--color-surface-accent)"
          fill-opacity="0.16"
        />
        <circle
          :cx="geometry.targetX"
          :cy="geometry.targetY"
          r="2.75"
          fill="var(--color-surface-accent)"
          stroke="var(--color-surface-canvas)"
          stroke-width="1.25"
        />
      </g>
    </svg>
  </Transition>
</template>
