<script setup lang="ts">
import { ArrowDown, ArrowUp, Check, GripVertical, Link2, Plus, ShieldAlert, X } from "@lucide/vue";
import { computed, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import UiButton from "../../../../shared/ui/UiButton.vue";
import { isMediaMetadataOnlySource, type SourceInclusionState } from "../source-inclusion";
import { useSortableDrag } from "./use-sortable-drag";

const props = defineProps<{
  sources: readonly SourceInclusionState[];
}>();

const emit = defineEmits<{
  reorder: [fromIndex: number, toIndex: number];
  remove: [nodeId: string];
  addLinked: [nodeId: string];
  changeInclusion: [];
}>();

const { t } = useI18n();
const containerRef = useTemplateRef<HTMLElement>("containerRef");

const sourceItems = computed(() => props.sources);
const includedNodeIds = computed(() => new Set(props.sources.map((item) => item.node.nodeId)));

const listDrag = useSortableDrag({
  items: sourceItems,
  getKey: (item) => item.node.nodeId,
  containerRef,
  itemSelector: "[data-source-id]",
  axis: "vertical",
  ghostScale: 1.02,
  ghostHeight: "auto",
  onCommitReorder(fromIndex, toIndex) {
    emit("reorder", fromIndex, toIndex);
  },
});

type ToggleField = "includeOwnNotes" | "includeQuotes" | "includeAssets" | "includeCitations";

function toggleField(item: SourceInclusionState, field: ToggleField) {
  item[field] = !item[field];
  emit("changeInclusion");
}

function availableLinkedNodes(item: SourceInclusionState) {
  return item.node.linkedNodes.filter((linked) => !includedNodeIds.value.has(linked.nodeId)).slice(0, 4);
}

function visibleToggles(item: SourceInclusionState) {
  const list: Array<{ field: ToggleField; active: boolean; label: string }> = [];
  if (item.node.ownText.trim().length > 0) {
    list.push({
      field: "includeOwnNotes",
      active: item.includeOwnNotes,
      label: t("spaces.publishing.sources.ownNotes"),
    });
  }
  if (item.node.quotedExcerpts.length > 0) {
    list.push({
      field: "includeQuotes",
      active: item.includeQuotes,
      label: t("spaces.publishing.sources.quotes"),
    });
  }
  if (item.node.assets.length > 0) {
    list.push({
      field: "includeAssets",
      active: item.includeAssets,
      label: `${t("spaces.publishing.sources.assets")} (${item.node.assets.length})`,
    });
  }
  if (item.node.citations.length > 0) {
    list.push({
      field: "includeCitations",
      active: item.includeCitations,
      label: `${t("spaces.publishing.sources.citations")} (${item.node.citations.length})`,
    });
  }
  return list;
}
</script>

<template>
  <section class="space-y-2.5 select-none">
    <div class="flex items-center justify-between">
      <h3 class="text-caption font-semibold text-fg-primary">
        {{ t("spaces.publishing.sources.title") }}
      </h3>
      <span class="rounded-full bg-surface-muted px-2 py-0.5 text-caption-sm text-fg-tertiary tabular-nums">
        {{ sources.length }}
      </span>
    </div>

    <div ref="containerRef" class="space-y-2">
      <TransitionGroup name="source-card">
        <div
          v-for="(item, index) in listDrag.orderedItems.value"
          :key="item.node.nodeId"
          :data-source-id="item.node.nodeId"
          class="rounded-panel border p-2.5"
          :class="
            listDrag.activeKey.value === item.node.nodeId
              ? 'border-dashed border-stroke-accent/60 bg-surface-accent-subtle/35'
              : 'border-stroke-divider bg-surface-raised transition-colors duration-120'
          "
        >
          <div :class="listDrag.activeKey.value === item.node.nodeId ? 'opacity-0' : ''">
            <div class="flex items-start gap-1.5">
              <button
                v-if="sources.length > 1"
                type="button"
                class="mt-0.5 cursor-grab rounded p-0.5 text-fg-tertiary transition-colors hover:bg-surface-control hover:text-fg-primary active:cursor-grabbing"
                :aria-label="t('spaces.publishing.sources.reorder')"
                @mousedown="listDrag.start($event, item.node.nodeId, index)"
              >
                <GripVertical class="size-3.5" />
              </button>
              <div class="min-w-0 flex-1">
                <span class="block truncate text-caption font-medium text-fg-primary">
                  {{ item.node.title }}
                </span>
                <p
                  v-if="isMediaMetadataOnlySource(item.node)"
                  class="mt-0.5 text-caption-sm text-fg-tertiary"
                >
                  {{ t("spaces.publishing.sources.mediaMetadataOnly") }}
                </p>
                <div
                  v-if="item.node.isPrivateSource"
                  class="mt-1 flex items-center gap-1 text-caption-sm text-fg-warning"
                >
                  <ShieldAlert class="size-3 shrink-0" />
                  <span>{{ t("spaces.publishing.sources.privateWarning") }}</span>
                </div>
              </div>
              <div v-if="!listDrag.activeKey.value" class="flex shrink-0 items-center gap-0.5">
                <button
                  v-if="index > 0"
                  type="button"
                  class="rounded p-0.5 text-fg-tertiary hover:bg-surface-control hover:text-fg-primary"
                  :aria-label="t('spaces.publishing.sources.moveUp')"
                  @click="emit('reorder', index, index - 1)"
                >
                  <ArrowUp class="size-3" />
                </button>
                <button
                  v-if="index < sources.length - 1"
                  type="button"
                  class="rounded p-0.5 text-fg-tertiary hover:bg-surface-control hover:text-fg-primary"
                  :aria-label="t('spaces.publishing.sources.moveDown')"
                  @click="emit('reorder', index, index + 1)"
                >
                  <ArrowDown class="size-3" />
                </button>
                <button
                  v-if="sources.length > 1"
                  type="button"
                  class="rounded p-0.5 text-fg-tertiary hover:bg-surface-danger-subtle hover:text-fg-danger"
                  :aria-label="t('common.remove')"
                  @click="emit('remove', item.node.nodeId)"
                >
                  <X class="size-3" />
                </button>
              </div>
            </div>

            <div v-if="visibleToggles(item).length > 0" class="mt-2 flex flex-wrap gap-1">
              <button
                v-for="toggle in visibleToggles(item)"
                :key="toggle.field"
                type="button"
                :aria-pressed="toggle.active"
                class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-caption-sm font-medium transition-colors duration-120"
                :class="
                  toggle.active
                    ? 'bg-surface-accent-subtle text-fg-accent ring-1 ring-stroke-accent/25 ring-inset'
                    : 'bg-surface-muted text-fg-tertiary hover:text-fg-secondary'
                "
                @click="toggleField(item, toggle.field)"
              >
                <Check v-if="toggle.active" class="size-2.5 shrink-0" :stroke-width="2.2" />
                <span>{{ toggle.label }}</span>
              </button>
            </div>

            <div
              v-if="availableLinkedNodes(item).length > 0"
              class="mt-2 border-t border-stroke-divider pt-1.5"
            >
              <p class="mb-1 flex items-center gap-1 text-caption-sm text-fg-tertiary">
                <Link2 class="size-3" />
                <span>{{ t("spaces.publishing.sources.relatedNodes") }}</span>
              </p>
              <div class="flex flex-wrap gap-1">
                <UiButton
                  v-for="linked in availableLinkedNodes(item)"
                  :key="linked.nodeId"
                  size="sm"
                  variant="ghost"
                  class="h-6 px-1.5 text-caption-sm"
                  @click="emit('addLinked', linked.nodeId)"
                >
                  <Plus class="size-3" />
                  <span class="max-w-44 truncate">{{ linked.title }}</span>
                </UiButton>
              </div>
            </div>
          </div>
        </div>
      </TransitionGroup>
    </div>

    <Teleport to="body">
      <div
        v-if="listDrag.activeItem.value && listDrag.ghostStyle.value"
        aria-hidden="true"
        class="pointer-events-none fixed top-0 left-0 z-50 rounded-panel border border-stroke-strong/70 bg-surface-raised p-2.5 shadow-popover will-change-transform"
        :style="listDrag.ghostStyle.value"
      >
        <div class="flex items-center gap-1.5">
          <GripVertical class="size-3.5 shrink-0 text-fg-tertiary" />
          <span class="truncate text-caption font-medium text-fg-primary">
            {{ listDrag.activeItem.value.node.title }}
          </span>
        </div>
      </div>
    </Teleport>
  </section>
</template>

<style scoped>
.source-card-move {
  transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
}

@media (prefers-reduced-motion: reduce) {
  .source-card-move {
    transition: none;
  }
}
</style>
