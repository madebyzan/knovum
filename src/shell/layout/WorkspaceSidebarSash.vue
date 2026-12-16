<script setup lang="ts">
import { useSidebarResize } from "./use-sidebar-resize";

const props = defineProps<{
  edge: "leading" | "trailing";
  controls: string;
  label: string;
  width: number;
  defaultWidth?: number;
  geometry: { minWidthPx: number; maxWidthPx: number };
}>();
const emit = defineEmits<{ resize: [value: number]; commit: []; collapse: [] }>();
const { begin, collapseArmed, dragging, end, keydown, move, reset } = useSidebarResize({
  edge: props.edge,
  geometry: props.geometry,
  defaultWidthPx: props.defaultWidth,
  width: () => props.width,
  onResize: (value) => emit("resize", value),
  onCommit: () => emit("commit"),
  onCollapse: () => emit("collapse"),
});
</script>

<template>
  <!--
    The divider takes no layout width: it sits directly on the column seam and reaches out for its
    hit area, stacking above the adjacent sidebar slot it resizes.
  -->
  <div
    class="workspace-sash relative z-50 w-0 shrink-0 self-stretch outline-none"
    role="separator"
    aria-orientation="vertical"
    :aria-controls="controls"
    :aria-label="label"
    :aria-valuenow="width"
    :aria-valuemin="geometry.minWidthPx"
    :aria-valuemax="geometry.maxWidthPx"
    :data-dragging="dragging || undefined"
    :data-collapse-armed="collapseArmed || undefined"
    tabindex="0"
    @keydown="keydown"
  >
    <span
      class="absolute inset-y-0 -left-1.5 flex w-3 cursor-col-resize touch-none justify-center"
      @pointerdown="begin"
      @pointermove="move"
      @pointerup="end"
      @pointercancel="end"
      @lostpointercapture="end"
      @dblclick="reset"
    >
      <span class="workspace-sash-line absolute inset-y-0 w-0.5 rounded-full" />
    </span>
  </div>
</template>

<style scoped>
.workspace-sash-line {
  background-color: transparent;
  transition: background-color 120ms var(--ease-standard), opacity 120ms var(--ease-standard);
}

.workspace-sash:hover .workspace-sash-line,
.workspace-sash:focus-visible .workspace-sash-line {
  background-color: var(--color-stroke-strong);
}

.workspace-sash[data-dragging] .workspace-sash-line {
  background-color: var(--color-surface-accent);
}

.workspace-sash[data-collapse-armed] .workspace-sash-line {
  background-color: var(--color-fg-tertiary);
  opacity: 0.7;
}
</style>
