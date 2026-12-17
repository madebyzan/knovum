<script setup lang="ts">
import { computed, onScopeDispose, useId, useTemplateRef, watch } from "vue";

import type { CanvasBackgroundPattern } from "../../../../../shared/contracts/generated/core/CanvasBackgroundPattern";
import { CANVAS_MAX_ZOOM } from "../../core/canvas-zoom";
import type { CanvasViewport } from "../../core/contracts/canvas-editor-port";
import type { CanvasPalette } from "../../host/use-canvas-palette";
import type { CanvasCamera } from "../viewport/canvas-camera";

const GRID_SPACING = 25;
const DOT_RADIUS = 1.1;
const MAX_CELL_SPAN = Math.ceil(GRID_SPACING * CANVAS_MAX_ZOOM);

type VisiblePattern = Exclude<CanvasBackgroundPattern, "none">;

const props = defineProps<{
  camera: CanvasCamera;
  palette: CanvasPalette;
  pattern: VisiblePattern;
  surface: { height: number; width: number };
  zoom: number;
}>();
const svgElement = useTemplateRef<SVGSVGElement>("svgElement");
const patternNode = useTemplateRef<SVGPatternElement>("patternNode");
const dot = useTemplateRef<SVGCircleElement>("dot");
const gridLines = useTemplateRef<SVGPathElement>("gridLines");
const patternId = `canvas-grid-${useId()}`;

const svgWidth = computed(() => props.surface.width + MAX_CELL_SPAN);
const svgHeight = computed(() => props.surface.height + MAX_CELL_SPAN);
let lastAppliedZoom: number | undefined;
let lastAppliedPattern: VisiblePattern | undefined;

/** Phase that keeps pattern intersections on every world multiple of the spacing, for any translation sign. */
function phase(translation: number, cell: number, mode: VisiblePattern) {
  const offset = mode === "dots" ? translation - cell / 2 : translation;
  return ((offset % cell) + cell) % cell;
}

/**
 * Translates the pre-rasterized SVG layer by one wrapped cell offset using a GPU compositor
 * `translate3d` instead of mutating `<pattern patternTransform>` on every pan frame. Because the
 * SVG is oversized by one max cell on each axis, shifting by `[phase - cell, phase)` covers the
 * entire stage surface with subpixel precision and zero SVG re-rasterization while panning.
 */
function applyPhase(svg: SVGSVGElement, camera: CanvasViewport, mode: VisiblePattern) {
  const cell = GRID_SPACING * camera.zoom;
  const x = phase(camera.x, cell, mode) - cell;
  const y = phase(camera.y, cell, mode) - cell;
  svg.style.transform = `translate3d(${x}px, ${y}px, 0)`;
}

/** The cell follows the zoom while dot radius and line stroke stay constant in screen pixels. */
function applyCell(node: SVGPatternElement, camera: CanvasViewport, mode: VisiblePattern) {
  const cell = GRID_SPACING * camera.zoom;
  lastAppliedZoom = camera.zoom;
  lastAppliedPattern = mode;
  node.setAttribute("width", String(cell));
  node.setAttribute("height", String(cell));
  if (mode === "dots" && dot.value) {
    dot.value.setAttribute("cx", String(cell / 2));
    dot.value.setAttribute("cy", String(cell / 2));
  } else if (mode === "grid" && gridLines.value) {
    gridLines.value.setAttribute("d", `M ${cell} 0 L 0 0 0 ${cell}`);
  }
  if (svgElement.value) applyPhase(svgElement.value, camera, mode);
}

function syncCameraFrame(camera: CanvasViewport) {
  const svg = svgElement.value;
  if (!svg) return;
  const node = patternNode.value;
  if (node && (camera.zoom !== lastAppliedZoom || props.pattern !== lastAppliedPattern)) {
    applyCell(node, camera, props.pattern);
    return;
  }
  applyPhase(svg, camera, props.pattern);
}

watch(
  [svgElement, patternNode, dot, gridLines, () => props.pattern, () => props.camera],
  ([svg, node, , , , camera]) => {
    if (node) applyCell(node, camera.get(), props.pattern);
    else if (svg) applyPhase(svg, camera.get(), props.pattern);
  },
  { flush: "post", immediate: true },
);

let stopFrames: (() => void) | undefined;
let stopReset: (() => void) | undefined;

function detachCameraObservers() {
  stopFrames?.();
  stopReset?.();
  stopFrames = undefined;
  stopReset = undefined;
}

watch(
  () => props.camera,
  (camera) => {
    detachCameraObservers();
    stopFrames = camera.observeFrames(syncCameraFrame);
    stopReset = camera.observeReset((next) => {
      if (patternNode.value) applyCell(patternNode.value, next, props.pattern);
      else if (svgElement.value) applyPhase(svgElement.value, next, props.pattern);
    });
  },
  { immediate: true },
);
onScopeDispose(detachCameraObservers);
</script>

<template>
  <svg
    ref="svgElement"
    aria-hidden="true"
    class="pointer-events-none absolute top-0 left-0 z-0 will-change-transform"
    :width="svgWidth"
    :height="svgHeight"
  >
    <defs>
      <pattern :id="patternId" ref="patternNode" patternUnits="userSpaceOnUse" width="25" height="25">
        <circle
          v-if="pattern === 'dots'"
          ref="dot"
          :r="DOT_RADIUS"
          :fill="palette.grid"
          cx="12.5"
          cy="12.5"
        />
        <path
          v-else
          ref="gridLines"
          d="M 25 0 L 0 0 0 25"
          fill="none"
          :stroke="palette.gridLine"
          stroke-width="1"
        />
      </pattern>
    </defs>
    <rect width="100%" height="100%" :fill="`url(#${patternId})`" />
  </svg>
</template>
