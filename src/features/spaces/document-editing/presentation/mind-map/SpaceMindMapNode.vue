<script setup lang="ts">
import { Minus } from "@lucide/vue";
import { computed } from "vue";

import type { MindMapDropPosition, MindMapLayoutNode } from "../../../model/mind-map/mind-map-document";
import { mindMapBranchColor } from "./mind-map-theme";

const props = defineProps<{
  node: MindMapLayoutNode;
  selected: boolean;
  editing: boolean;
  editingDraft: string;
  dropPosition?: MindMapDropPosition | undefined;
}>();

const emit = defineEmits<{
  select: [];
  activate: [];
  startEdit: [];
  "update:editingDraft": [value: string];
  commitEdit: [];
  cancelEdit: [];
  toggleCollapse: [];
  keydown: [event: KeyboardEvent];
  pointerDragStart: [event: MouseEvent];
}>();

const accentColor = computed(() => mindMapBranchColor(props.node.colorIndex));
const citationCount = computed(() => props.node.branch?.citationIndices.length ?? 0);
const staleCount = computed(() => props.node.branch?.staleCitationCount ?? 0);

const containerStyle = computed(() => ({
  left: `${props.node.xPx}px`,
  top: `${props.node.yPx}px`,
  width: `${props.node.widthPx}px`,
  minHeight: `${props.node.heightPx}px`,
  ...(props.selected && props.node.depth > 0
    ? {
        borderColor: accentColor.value,
        backgroundColor: `color-mix(in oklch, ${accentColor.value} 8%, var(--color-surface-raised))`,
      }
    : {}),
}));

const surfaceClasses = computed(() => {
  if (props.node.depth === 0) {
    return props.selected
      ? "rounded-xl bg-surface-inverse text-fg-inverse shadow-panel ring-2 ring-stroke-accent/70 ring-offset-2 ring-offset-surface-canvas"
      : "rounded-xl bg-surface-inverse text-fg-inverse shadow-panel";
  }
  if (props.node.depth === 1) {
    return props.selected
      ? "rounded-lg border shadow-control text-fg-primary"
      : "rounded-lg border border-stroke-default bg-surface-raised text-fg-primary shadow-control hover:border-stroke-default-hover";
  }
  return props.selected
    ? "rounded-md border text-fg-primary"
    : "rounded-md border border-transparent bg-surface-canvas/75 text-fg-primary hover:border-stroke-default hover:bg-surface-raised/90";
});
</script>

<template>
  <div
    role="treeitem"
    tabindex="0"
    :data-testid="`mind-map-node-${node.id}`"
    :data-mind-map-node-id="node.id"
    :data-mind-map-node-root="node.depth === 0 ? 'true' : 'false'"
    :aria-selected="selected"
    :aria-expanded="node.hasChildren ? !node.collapsed : undefined"
    class="group absolute flex items-center transition-colors duration-100 ease-standard outline-none focus-visible:ring-2 focus-visible:ring-stroke-focus"
    :class="[
      surfaceClasses,
      node.depth === 0
        ? 'justify-center px-4 py-2.5 text-center'
        : node.depth === 1
          ? 'px-3.5 py-2'
          : 'px-2.5 py-1.5',
      dropPosition === 'inside' && 'ring-2 ring-stroke-accent',
      dropPosition === 'before' && 'border-t-2 border-t-stroke-accent',
      dropPosition === 'after' && 'border-b-2 border-b-stroke-accent',
    ]"
    :style="containerStyle"
    @click.stop="emit('select')"
    @dblclick.stop="emit('startEdit')"
    @keydown="emit('keydown', $event)"
    @mousedown="emit('pointerDragStart', $event)"
  >
    <span
      v-if="node.depth === 1"
      aria-hidden="true"
      class="pointer-events-none absolute top-1.5 bottom-1.5 w-[3.5px] rounded-full"
      :class="node.side === 'left' ? 'right-1' : 'left-1'"
      :style="{ backgroundColor: accentColor }"
    />

    <input
      v-if="editing"
      :value="editingDraft"
      :data-mind-map-edit-input="node.id"
      type="text"
      class="min-w-0 flex-1 rounded px-1 py-0.5 text-label font-medium outline-none"
      :class="
        node.depth === 0
          ? 'bg-surface-raised text-center text-fg-primary'
          : 'bg-surface-canvas text-fg-primary ring-1 ring-stroke-accent'
      "
      @input="emit('update:editingDraft', ($event.target as HTMLInputElement).value)"
      @blur="emit('commitEdit')"
      @keydown.enter.stop.prevent="emit('commitEdit')"
      @keydown.esc.stop.prevent="emit('cancelEdit')"
    />
    <div
      v-else
      class="flex min-w-0 flex-1 items-center gap-1.5"
      :class="[
        node.depth === 0
          ? 'justify-center'
          : node.side === 'left'
            ? 'flex-row-reverse text-right'
            : 'text-left',
        node.depth === 1 && (node.side === 'left' ? 'pr-1.5' : 'pl-1.5'),
      ]"
    >
      <span
        class="line-clamp-2 min-w-0 flex-1 leading-[1.4]"
        :class="
          node.depth === 0
            ? 'text-body-lg font-semibold'
            : node.depth === 1
              ? 'text-label font-medium'
              : 'text-label font-normal text-fg-primary/90'
        "
        :title="node.title"
      >
        {{ node.title }}
      </span>
      <span
        v-if="citationCount > 0"
        class="inline-flex h-4 shrink-0 items-center rounded-full px-1.5 text-caption-sm font-medium tabular-nums"
        :class="
          staleCount > 0 ? 'bg-surface-warning-subtle text-fg-warning' : 'bg-surface-control text-fg-tertiary'
        "
      >
        {{ citationCount }}
      </span>
    </div>

    <button
      v-if="node.hasChildren && node.depth > 0"
      type="button"
      :data-testid="`mind-map-collapse-${node.id}`"
      class="absolute top-1/2 z-10 inline-flex h-5 min-w-5 -translate-y-1/2 items-center justify-center rounded-full border text-caption-sm font-medium tabular-nums transition-opacity duration-100 ease-standard"
      :class="[
        node.side === 'left' ? '-left-3 -translate-x-1/2' : '-right-3 translate-x-1/2',
        node.collapsed
          ? 'px-1.5 opacity-100 shadow-control'
          : 'border-stroke-default bg-surface-raised text-fg-tertiary opacity-0 group-hover:opacity-100 hover:border-stroke-strong hover:text-fg-primary focus-visible:opacity-100',
      ]"
      :style="
        node.collapsed
          ? {
              borderColor: accentColor,
              backgroundColor: 'var(--color-surface-raised)',
              color: accentColor,
            }
          : undefined
      "
      @click.stop="emit('toggleCollapse')"
    >
      <span v-if="node.collapsed">+{{ node.hiddenDescendantCount }}</span>
      <Minus v-else class="size-2.5" :stroke-width="2" />
    </button>
  </div>
</template>
