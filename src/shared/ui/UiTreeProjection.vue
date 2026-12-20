<script setup lang="ts">
import { ChevronRight, Minus, Plus, RotateCcw } from "@lucide/vue";
import { computed } from "vue";

import type { TreeDropPosition, TreeProjectionCenter, TreeProjectionItem } from "./tree-projection-geometry";
import { treeBadgeClass, treeEdgeStroke, useTreeProjectionInteraction } from "./tree-projection-interaction";
import { computeBidirectionalTreeLayout, computeTreeProjectionLayout } from "./tree-projection-layout";
import UiIconButton from "./UiIconButton.vue";

const props = withDefaults(
  defineProps<{
    root?: TreeProjectionItem | undefined;
    center?: TreeProjectionCenter | undefined;
    leftBranches?: readonly TreeProjectionItem[] | undefined;
    rightBranches?: readonly TreeProjectionItem[] | undefined;
    selectedId?: string | undefined;
    editable?: boolean;
    draggableBranches?: boolean;
    emptyText?: string | undefined;
    zoomInLabel?: string | undefined;
    zoomOutLabel?: string | undefined;
    resetZoomLabel?: string | undefined;
  }>(),
  {
    editable: false,
    draggableBranches: false,
    zoomInLabel: "Zoom in",
    zoomOutLabel: "Zoom out",
    resetZoomLabel: "Reset zoom",
  },
);

const emit = defineEmits<{
  select: [id: string];
  activate: [id: string];
  insertChild: [parentId: string];
  insertSibling: [nodeId: string];
  rename: [payload: { id: string; title: string }];
  remove: [id: string];
  move: [payload: { sourceId: string; targetId: string; position: TreeDropPosition }];
}>();

const interaction = useTreeProjectionInteraction({
  isEditable: () => props.editable,
  isDraggable: () => props.draggableBranches,
  onActivate: (id) => emit("activate", id),
  onInsertChild: (parentId) => emit("insertChild", parentId),
  onInsertSibling: (nodeId) => emit("insertSibling", nodeId),
  onRename: (payload) => emit("rename", payload),
  onRemove: (id) => emit("remove", id),
  onMove: (payload) => emit("move", payload),
});

const { collapsedIds, zoomScale, editingId, editingDraft, dropTarget } = interaction;

const layout = computed(() => {
  if (props.center) {
    return computeBidirectionalTreeLayout(props.center, props.leftBranches ?? [], props.rightBranches ?? [], {
      collapsedIds: collapsedIds.value,
    });
  }
  if (props.root) {
    return computeTreeProjectionLayout(props.root, { collapsedIds: collapsedIds.value });
  }
  return { nodes: [], edges: [], widthPx: 320, heightPx: 160 };
});
</script>

<template>
  <div class="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-surface-canvas select-none">
    <div class="min-h-0 flex-1 overflow-auto p-4">
      <div
        v-if="layout.nodes.length"
        data-testid="tree-projection-stage"
        class="relative origin-top-left transition-transform duration-100 ease-standard"
        :style="{
          width: `${layout.widthPx}px`,
          height: `${layout.heightPx}px`,
          transform: `scale(${zoomScale})`,
        }"
      >
        <svg
          class="pointer-events-none absolute inset-0 overflow-visible"
          :width="layout.widthPx"
          :height="layout.heightPx"
        >
          <g v-for="edge in layout.edges" :key="edge.id">
            <path
              :d="edge.path"
              fill="none"
              :stroke="treeEdgeStroke(edge.tone)"
              stroke-width="1.25"
              stroke-linecap="round"
            />
            <text
              v-if="edge.label"
              :x="edge.labelX"
              :y="edge.labelY"
              text-anchor="middle"
              class="fill-fg-tertiary text-caption-sm font-medium"
            >
              {{ edge.label }}
            </text>
          </g>
        </svg>

        <div
          v-for="node in layout.nodes"
          :key="node.id"
          role="treeitem"
          tabindex="0"
          :data-testid="`tree-node-${node.id}`"
          :data-tree-node-id="node.id"
          :data-tree-node-root="node.depth === 0 ? 'true' : 'false'"
          :aria-selected="selectedId === node.id"
          :aria-expanded="node.hasChildren ? !node.collapsed : undefined"
          class="group absolute flex flex-col justify-center rounded-lg border bg-surface-raised px-3 py-2 text-left shadow-control transition-colors duration-100 ease-standard outline-none focus-visible:ring-2 focus-visible:ring-stroke-focus"
          :class="[
            selectedId === node.id
              ? 'border-stroke-accent bg-surface-accent-subtle/40'
              : node.depth === 0
                ? 'border-stroke-strong bg-surface-panel'
                : 'border-stroke-default hover:border-stroke-default-hover',
            dropTarget?.id === node.id && dropTarget.position === 'inside' && 'ring-2 ring-stroke-accent',
            dropTarget?.id === node.id &&
              dropTarget.position === 'before' &&
              'border-t-2 border-t-stroke-accent',
            dropTarget?.id === node.id &&
              dropTarget.position === 'after' &&
              'border-b-2 border-b-stroke-accent',
          ]"
          :style="{
            left: `${node.xPx}px`,
            top: `${node.yPx}px`,
            width: `${node.widthPx}px`,
            minHeight: `${node.heightPx}px`,
          }"
          @click="emit('select', node.id)"
          @dblclick="editable ? interaction.beginRename(node) : emit('activate', node.id)"
          @keydown="interaction.handleNodeKeydown($event, node)"
          @mousedown="interaction.startBranchDrag($event, node)"
        >
          <div class="flex min-w-0 items-center gap-1.5">
            <input
              v-if="editingId === node.id"
              v-model="editingDraft"
              :data-tree-edit-input="node.id"
              type="text"
              class="min-w-0 flex-1 rounded bg-surface-canvas px-1 py-0.5 text-label font-medium text-fg-primary ring-1 ring-stroke-accent outline-none"
              @blur="interaction.commitRename"
              @keydown.enter.stop.prevent="interaction.commitRename"
              @keydown.esc.stop.prevent="editingId = undefined"
            />
            <span
              v-else
              class="min-w-0 flex-1 truncate text-label text-fg-primary"
              :class="node.depth === 0 ? 'font-semibold' : 'font-medium'"
              :title="node.item.title"
            >
              {{ node.item.title }}
            </span>
            <button
              v-if="node.hasChildren"
              type="button"
              :data-testid="`tree-collapse-${node.id}`"
              class="inline-flex h-5 shrink-0 items-center gap-0.5 rounded px-1 text-caption-sm text-fg-tertiary transition-colors hover:bg-surface-control hover:text-fg-primary"
              @click.stop="interaction.toggleCollapse(node.id)"
            >
              <ChevronRight
                class="size-3 transition-transform duration-100"
                :class="!node.collapsed && 'rotate-90'"
              />
              <span v-if="node.collapsed" class="tabular-nums">{{ node.hiddenDescendantCount }}</span>
            </button>
          </div>
          <p v-if="node.item.subtitle" class="mt-0.5 truncate text-caption-sm text-fg-tertiary">
            {{ node.item.subtitle }}
          </p>
          <div v-if="node.item.badges?.length" class="mt-1 flex flex-wrap items-center gap-1">
            <span
              v-for="(badge, index) in node.item.badges"
              :key="`${node.id}:badge:${index}`"
              class="rounded-full px-1.5 py-px text-caption-sm font-medium tabular-nums"
              :class="treeBadgeClass(badge.tone)"
            >
              {{ badge.label }}
            </span>
          </div>
        </div>
      </div>
      <div
        v-else-if="emptyText"
        class="flex h-full min-h-40 items-center justify-center text-caption text-fg-tertiary"
      >
        {{ emptyText }}
      </div>
    </div>

    <div
      class="absolute right-3 bottom-3 flex items-center gap-0.5 rounded-lg border border-stroke-default bg-surface-raised/95 p-0.5 shadow-control"
    >
      <UiIconButton size="sm" :label="zoomOutLabel" @click="interaction.stepZoom(-0.15)">
        <Minus class="size-3.5" />
      </UiIconButton>
      <span class="px-1.5 text-caption-sm font-medium text-fg-secondary tabular-nums">
        {{ Math.round(zoomScale * 100) }}%
      </span>
      <UiIconButton size="sm" :label="zoomInLabel" @click="interaction.stepZoom(0.15)">
        <Plus class="size-3.5" />
      </UiIconButton>
      <UiIconButton size="sm" :label="resetZoomLabel" @click="zoomScale = 1">
        <RotateCcw class="size-3.5" />
      </UiIconButton>
    </div>
  </div>
</template>
