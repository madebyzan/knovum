<script setup lang="ts">
import { ArrowRight, Play } from "@lucide/vue";
import { onBeforeUnmount, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import { spaceCanvasOverviewSource } from "../../assets/node-preview-source";
import { nodeIcon } from "../../canvas/host/presentation/node-icon";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import type { LineageNeighbor } from "../../model/reading/reader-spatial-tether";
import { activateSpatialTether, clearSpatialTether } from "../spatial-tether-session";

const props = defineProps<{
  sourceNodeId: string;
  sources: readonly LineageNeighbor[];
  derived: readonly LineageNeighbor[];
}>();

const emit = defineEmits<{
  openNeighbor: [node: SpaceCanvasNode];
  locateNeighbor: [nodeId: string];
}>();

const { t } = useI18n();
const hoveredNodeId = shallowRef<string>();

function thumbnailFor(node: SpaceCanvasNode): string {
  return spaceCanvasOverviewSource(node.data);
}

function handlePointerEnter(event: PointerEvent, node: SpaceCanvasNode) {
  const trigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
  if (!trigger) return;
  const rect = trigger.getBoundingClientRect();
  hoveredNodeId.value = node.id;
  activateSpatialTether({
    sourceNodeId: props.sourceNodeId,
    targetNodeId: node.id,
    originClientX: rect.right,
    originClientY: rect.top + rect.height / 2,
  });
}

function handlePointerLeave(nodeId: string) {
  if (hoveredNodeId.value === nodeId) hoveredNodeId.value = undefined;
  clearSpatialTether(nodeId);
}

function handleActivate(event: MouseEvent, node: SpaceCanvasNode) {
  clearSpatialTether(node.id);
  if (event.metaKey || event.ctrlKey) {
    emit("locateNeighbor", node.id);
    return;
  }
  emit("openNeighbor", node);
}

onBeforeUnmount(() => {
  if (hoveredNodeId.value) clearSpatialTether(hoveredNodeId.value);
});
</script>

<template>
  <div
    v-if="sources.length || derived.length"
    data-reader-ignore-selection
    class="mt-4 flex flex-wrap items-end gap-x-4 gap-y-2.5 rounded-panel border border-stroke-divider/60 bg-surface-panel/45 px-3 py-2.5 select-none"
    :title="t('spaces.inspector.reader.lineageLocateHint')"
  >
    <div v-if="sources.length" class="min-w-0">
      <div class="mb-1.5 text-[10px] font-medium tracking-[0.06em] text-fg-tertiary uppercase">
        {{ t("spaces.inspector.reader.lineageSources") }}
      </div>
      <div class="flex flex-wrap items-center gap-1.5">
        <button
          v-for="entry in sources"
          :key="entry.node.id"
          type="button"
          :title="entry.node.data.title"
          :aria-label="entry.node.data.title"
          class="group relative flex h-10 w-14 shrink-0 flex-col items-center justify-center overflow-hidden rounded-md border bg-surface-canvas transition-all duration-150 ease-standard hover:-translate-y-0.5 hover:shadow-xs focus-visible:outline-2 focus-visible:outline-stroke-focus"
          :class="
            hoveredNodeId === entry.node.id
              ? 'border-surface-accent/70 ring-2 ring-surface-accent/18'
              : 'border-stroke-divider/80 hover:border-surface-accent/55'
          "
          @pointerenter="handlePointerEnter($event, entry.node)"
          @pointerleave="handlePointerLeave(entry.node.id)"
          @click="handleActivate($event, entry.node)"
        >
          <img
            v-if="thumbnailFor(entry.node)"
            :src="thumbnailFor(entry.node)"
            :alt="entry.node.data.title"
            class="size-full object-cover"
            draggable="false"
          />
          <template v-else>
            <component
              :is="nodeIcon(entry.node.data.kind)"
              class="size-3.5 text-fg-tertiary transition-colors group-hover:text-fg-primary"
              :stroke-width="1.6"
            />
            <span class="mt-0.5 max-w-full truncate px-1 text-[9px] leading-tight text-fg-tertiary">
              {{ entry.node.data.title }}
            </span>
          </template>
          <span
            v-if="entry.node.data.kind === 'video' && thumbnailFor(entry.node)"
            class="pointer-events-none absolute inset-0 grid place-items-center bg-black/20"
          >
            <Play class="size-3 fill-white text-white drop-shadow-xs" />
          </span>
        </button>
      </div>
    </div>

    <ArrowRight
      v-if="sources.length && derived.length"
      class="mb-3 size-3.5 shrink-0 text-fg-tertiary/60"
      :stroke-width="1.6"
      aria-hidden="true"
    />

    <div v-if="derived.length" class="min-w-0">
      <div class="mb-1.5 text-[10px] font-medium tracking-[0.06em] text-fg-tertiary uppercase">
        {{ t("spaces.inspector.reader.lineageDerived") }}
      </div>
      <div class="flex flex-wrap items-center gap-1.5">
        <button
          v-for="entry in derived"
          :key="entry.node.id"
          type="button"
          :title="entry.node.data.title"
          :aria-label="entry.node.data.title"
          class="group relative flex h-10 w-14 shrink-0 flex-col items-center justify-center overflow-hidden rounded-md border bg-surface-canvas transition-all duration-150 ease-standard hover:-translate-y-0.5 hover:shadow-xs focus-visible:outline-2 focus-visible:outline-stroke-focus"
          :class="
            hoveredNodeId === entry.node.id
              ? 'border-surface-accent/70 ring-2 ring-surface-accent/18'
              : 'border-stroke-divider/80 hover:border-surface-accent/55'
          "
          @pointerenter="handlePointerEnter($event, entry.node)"
          @pointerleave="handlePointerLeave(entry.node.id)"
          @click="handleActivate($event, entry.node)"
        >
          <img
            v-if="thumbnailFor(entry.node)"
            :src="thumbnailFor(entry.node)"
            :alt="entry.node.data.title"
            class="size-full object-cover"
            draggable="false"
          />
          <template v-else>
            <component
              :is="nodeIcon(entry.node.data.kind)"
              class="size-3.5 text-fg-tertiary transition-colors group-hover:text-fg-primary"
              :stroke-width="1.6"
            />
            <span class="mt-0.5 max-w-full truncate px-1 text-[9px] leading-tight text-fg-tertiary">
              {{ entry.node.data.title }}
            </span>
          </template>
        </button>
      </div>
    </div>
  </div>
</template>
