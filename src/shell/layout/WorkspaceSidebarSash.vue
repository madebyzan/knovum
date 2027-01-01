<script setup lang="ts">
import { useSidebarResize } from "./use-sidebar-resize";

const props = defineProps<{
  edge: "leading" | "trailing";
  controls: string;
  label: string;
  widthPx: number;
  defaultWidthPx?: number;
  geometry: { minWidthPx: number; maxWidthPx: number };
}>();
const emit = defineEmits<{
  resize: [value: number];
  commit: [];
  collapse: [];
  "dragging-change": [dragging: boolean];
  overshoot: [payload: { offsetPx: number; progress: number }];
}>();
const { begin, collapseArmed, dragging, end, keydown, move, reset } = useSidebarResize({
  edge: props.edge,
  geometry: props.geometry,
  defaultWidthPx: props.defaultWidthPx,
  width: () => props.widthPx,
  onResize: (value) => emit("resize", value),
  onCommit: () => emit("commit"),
  onCollapse: () => emit("collapse"),
  onDraggingChange: (active) => emit("dragging-change", active),
  onOvershootChange: (offsetPx, progress) => emit("overshoot", { offsetPx, progress }),
});
</script>

<template>
  <!--
    The divider sits directly on the column seam with zero layout width. On the leading edge the
    hit area reaches out symmetrically and clears the 12px top/bottom stage curve; on the trailing
    edge the hit area covers the 1px sidebar border and canvas side (`-8px..+1px`) without extending
    underneath the native child WKWebView (`>= +1px`), preventing macOS dual-WKWebView cursor fights
    while keeping the highlight line aligned dead-on the 1px border.
  -->
  <div
    class="workspace-sash absolute inset-y-0 z-50 w-0 outline-none"
    :class="edge === 'leading' ? 'workspace-sash-leading' : 'workspace-sash-trailing'"
    role="separator"
    aria-orientation="vertical"
    :aria-controls="controls"
    :aria-label="label"
    :aria-valuenow="widthPx"
    :aria-valuemin="geometry.minWidthPx"
    :aria-valuemax="geometry.maxWidthPx"
    :data-dragging="dragging || undefined"
    :data-collapse-armed="collapseArmed || undefined"
    tabindex="0"
    @keydown="keydown"
  >
    <span
      class="absolute flex cursor-col-resize touch-none"
      :class="edge === 'leading' ? 'inset-y-3 -left-1.5 w-3' : 'inset-y-0 -left-2 w-[9px]'"
      @pointerdown="begin"
      @pointermove="move"
      @pointerup="end"
      @pointercancel="end"
      @lostpointercapture="end"
      @dblclick="reset"
    />
    <span
      aria-hidden="true"
      class="workspace-sash-line pointer-events-none absolute rounded-full"
      :class="edge === 'leading' ? 'inset-y-3 left-0 -translate-x-1/2' : 'inset-y-0 -right-px'"
    />
  </div>
</template>

<style scoped>
.workspace-sash-leading {
  left: var(--workspace-leading-edge);
}

.workspace-sash-trailing {
  right: var(--workspace-trailing-edge);
}

.workspace-sash-line {
  width: 1px;
  background-color: transparent;
  transition:
    background-color 140ms var(--ease-standard) 80ms,
    width 140ms var(--ease-standard) 80ms,
    opacity 140ms var(--ease-standard) 80ms;
}

.workspace-sash:hover .workspace-sash-line,
.workspace-sash:focus-visible .workspace-sash-line {
  background-color: var(--color-stroke-strong);
}

.workspace-sash[data-dragging] .workspace-sash-line {
  width: 2px;
  background-color: var(--color-surface-accent);
  transition-delay: 0ms;
}

.workspace-sash[data-collapse-armed] .workspace-sash-line {
  width: 2px;
  background-color: var(--color-fg-tertiary);
  opacity: 0.72;
  transition-delay: 0ms;
}
</style>
