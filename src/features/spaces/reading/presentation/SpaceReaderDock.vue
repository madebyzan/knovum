<script setup lang="ts">
import { useElementSize } from "@vueuse/core";
import { clamp } from "es-toolkit";
import { computed, defineAsyncComponent, onBeforeUnmount, shallowRef, useTemplateRef, watch } from "vue";

import SpaceSourceReader from "./SpaceSourceReader.vue";

const SpaceReaderRelatedRail = defineAsyncComponent(() => import("./SpaceReaderRelatedRail.vue"));

const props = withDefaults(
  defineProps<{
    active?: boolean;
    activeSpaceId: string | undefined;
    readingNodeId: string | undefined;
    readerFocused: boolean;
    relatedRailVisible: boolean;
    readerMinWidth: number;
    readerMaxWidth: number;
    readerTargetWidth: number;
    canSplitReference: boolean;
    stageWidthPx: number;
  }>(),
  { active: true },
);

const emit = defineEmits<{
  resize: [percent: number];
  insetChange: [widthPx: number];
}>();

const dockRoot = useTemplateRef<HTMLElement>("dockRoot");
const { width: dockWidthPx } = useElementSize(dockRoot);
const dragging = shallowRef(false);
let activePointerId: number | undefined;
let activeHandle: HTMLElement | undefined;
let pendingResizePercent: number | undefined;
let resizeFrame: number | undefined;

const readerPaneStyle = computed(() => {
  if (props.readerFocused) return { width: "100%" };
  const px = props.stageWidthPx > 0 ? Math.round((props.stageWidthPx * props.readerTargetWidth) / 100) : 0;
  return px > 0 ? { width: `${px}px` } : { width: `${props.readerTargetWidth}%` };
});

watch(
  [dockWidthPx, () => props.readerFocused, () => props.active],
  ([width, focused, active]) => {
    if (!active) return;
    emit("insetChange", focused ? 0 : Math.round(width));
  },
  { immediate: true },
);

function flushPendingResize() {
  if (resizeFrame !== undefined) {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = undefined;
  }
  if (pendingResizePercent === undefined) return;
  const percent = pendingResizePercent;
  pendingResizePercent = undefined;
  emit("resize", percent);
}

function onHandlePointerDown(event: PointerEvent) {
  if (props.readerFocused || props.stageWidthPx <= 0) return;
  const handle = event.currentTarget as HTMLElement | null;
  if (!handle) return;
  event.preventDefault();
  dragging.value = true;
  activePointerId = event.pointerId;
  activeHandle = handle;
  handle.setPointerCapture(event.pointerId);
}

function onHandlePointerMove(event: PointerEvent) {
  if (!dragging.value || event.pointerId !== activePointerId || props.stageWidthPx <= 0) return;
  const rect = dockRoot.value?.parentElement?.getBoundingClientRect();
  if (!rect || rect.width <= 0) return;
  pendingResizePercent = clamp(
    ((event.clientX - rect.left) / rect.width) * 100,
    props.readerMinWidth,
    props.readerMaxWidth,
  );
  if (resizeFrame !== undefined) return;
  resizeFrame = requestAnimationFrame(() => {
    resizeFrame = undefined;
    flushPendingResize();
  });
}

function releaseHandle() {
  flushPendingResize();
  if (activeHandle && activePointerId !== undefined) {
    try {
      activeHandle.releasePointerCapture(activePointerId);
    } catch {
      // Ignore if pointer capture was already released by the browser.
    }
  }
  dragging.value = false;
  activePointerId = undefined;
  activeHandle = undefined;
}

onBeforeUnmount(() => {
  releaseHandle();
  emit("insetChange", 0);
});
</script>

<template>
  <!--
    Decoupled Reading Dock: sits above the permanently full-bleed `#space-canvas` so opening,
    closing, resizing, or tab-switching Reading Mode causes zero canvas layout reflow or
    Konva/WebKit re-rasterization.
  -->
  <div
    ref="dockRoot"
    id="source-reader"
    class="pointer-events-none absolute inset-y-0 left-0 z-20 flex min-h-0"
    :class="readerFocused ? 'inset-x-0' : ''"
  >
    <div
      class="pointer-events-auto relative flex h-full min-h-0 shrink-0 flex-col bg-surface-panel"
      :style="readerPaneStyle"
    >
      <SpaceSourceReader host="canvas" :active="active" :can-split-reference="canSplitReference" />
    </div>
    <div
      v-if="!readerFocused"
      role="separator"
      aria-orientation="vertical"
      :data-state="dragging ? 'drag' : 'inactive'"
      class="group pointer-events-auto relative z-30 w-0 shrink-0 self-stretch bg-transparent outline-none"
      @pointerdown="onHandlePointerDown"
      @pointermove="onHandlePointerMove"
      @pointerup="releaseHandle"
      @pointercancel="releaseHandle"
    >
      <span class="absolute inset-y-0 -left-2.5 flex w-5 cursor-col-resize justify-center">
        <span
          class="absolute inset-y-2 w-0.5 rounded-full bg-transparent transition-colors duration-100 group-hover:bg-surface-accent group-data-[state=drag]:bg-surface-accent"
        />
      </span>
    </div>
    <div v-if="relatedRailVisible" class="pointer-events-auto flex h-full min-h-0 shrink-0">
      <SpaceReaderRelatedRail :node-id="readingNodeId" />
    </div>
  </div>
</template>
