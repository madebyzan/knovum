<script setup lang="ts">
import { ArrowDown, ArrowUp, GripVertical, Link2, Plus, ShieldAlert, X } from "@lucide/vue";
import { useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import UiButton from "../../../../shared/ui/UiButton.vue";
import { usePointerDrag } from "../../../../shared/ui/use-pointer-drag";
import type { SourceInclusionState } from "../source-inclusion";

defineProps<{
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

const drag = usePointerDrag<number, number>({
  targetAt(point) {
    const root = containerRef.value;
    if (!root) return undefined;
    for (const el of root.querySelectorAll<HTMLElement>("[data-source-index]")) {
      const rect = el.getBoundingClientRect();
      if (point.y >= rect.top && point.y <= rect.bottom) {
        return Number(el.dataset.sourceIndex);
      }
    }
    return undefined;
  },
  drop(fromIndex, toIndex) {
    emit("reorder", fromIndex, toIndex);
  },
});

type ToggleField =
  | "includeOwnNotes"
  | "includeQuotes"
  | "includeAssets"
  | "includeCitations"
  | "includeLinkedEvidence";

function toggleField(item: SourceInclusionState, field: ToggleField) {
  item[field] = !item[field];
  emit("changeInclusion");
}
</script>

<template>
  <section class="space-y-2.5">
    <div class="flex items-center justify-between">
      <h3 class="text-caption font-semibold text-fg-primary">
        {{ t("spaces.publishing.sources.title") }}
      </h3>
      <span class="rounded-full bg-surface-muted px-2 py-0.5 text-caption-sm text-fg-tertiary tabular-nums">
        {{ sources.length }}
      </span>
    </div>

    <div ref="containerRef" class="space-y-2">
      <div
        v-for="(item, index) in sources"
        :key="item.node.nodeId"
        :data-source-index="index"
        class="rounded-panel border bg-surface-raised p-2.5 transition-colors"
        :class="
          drag.drag.value?.target === index
            ? 'border-stroke-accent bg-surface-accent-subtle'
            : 'border-stroke-divider'
        "
      >
        <div class="flex items-start gap-1.5">
          <button
            type="button"
            class="mt-0.5 cursor-grab text-fg-tertiary hover:text-fg-primary active:cursor-grabbing"
            :aria-label="t('spaces.publishing.sources.reorder')"
            @mousedown="drag.start($event, index)"
          >
            <GripVertical class="size-3.5" />
          </button>
          <div class="min-w-0 flex-1">
            <span class="block truncate text-caption font-medium text-fg-primary">
              {{ item.node.title }}
            </span>
            <div
              v-if="item.node.isPrivateSource"
              class="mt-1 flex items-center gap-1 text-caption-sm text-fg-warning"
            >
              <ShieldAlert class="size-3 shrink-0" />
              <span>{{ t("spaces.publishing.sources.privateWarning") }}</span>
            </div>
          </div>
          <div class="flex shrink-0 items-center gap-0.5">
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

        <div class="mt-2 flex flex-wrap gap-1">
          <button
            type="button"
            class="rounded-full px-2 py-0.5 text-caption-sm font-medium transition-colors"
            :class="
              item.includeOwnNotes
                ? 'bg-surface-accent-subtle text-fg-accent'
                : 'bg-surface-muted text-fg-tertiary hover:text-fg-secondary'
            "
            @click="toggleField(item, 'includeOwnNotes')"
          >
            {{ t("spaces.publishing.sources.ownNotes") }}
          </button>
          <button
            v-if="item.node.quotedExcerpts.length > 0"
            type="button"
            class="rounded-full px-2 py-0.5 text-caption-sm font-medium transition-colors"
            :class="
              item.includeQuotes
                ? 'bg-surface-accent-subtle text-fg-accent'
                : 'bg-surface-muted text-fg-tertiary hover:text-fg-secondary'
            "
            @click="toggleField(item, 'includeQuotes')"
          >
            {{ t("spaces.publishing.sources.quotes") }}
          </button>
          <button
            v-if="item.node.assets.length > 0"
            type="button"
            class="rounded-full px-2 py-0.5 text-caption-sm font-medium transition-colors"
            :class="
              item.includeAssets
                ? 'bg-surface-accent-subtle text-fg-accent'
                : 'bg-surface-muted text-fg-tertiary hover:text-fg-secondary'
            "
            @click="toggleField(item, 'includeAssets')"
          >
            {{ t("spaces.publishing.sources.assets") }} ({{ item.node.assets.length }})
          </button>
          <button
            v-if="item.node.citations.length > 0"
            type="button"
            class="rounded-full px-2 py-0.5 text-caption-sm font-medium transition-colors"
            :class="
              item.includeCitations
                ? 'bg-surface-accent-subtle text-fg-accent'
                : 'bg-surface-muted text-fg-tertiary hover:text-fg-secondary'
            "
            @click="toggleField(item, 'includeCitations')"
          >
            {{ t("spaces.publishing.sources.citations") }}
          </button>
          <button
            v-if="item.node.linkedNodes.length > 0"
            type="button"
            class="rounded-full px-2 py-0.5 text-caption-sm font-medium transition-colors"
            :class="
              item.includeLinkedEvidence
                ? 'bg-surface-accent-subtle text-fg-accent'
                : 'bg-surface-muted text-fg-tertiary hover:text-fg-secondary'
            "
            @click="toggleField(item, 'includeLinkedEvidence')"
          >
            {{ t("spaces.publishing.sources.linkedEvidence") }}
          </button>
        </div>

        <div v-if="item.node.linkedNodes.length > 0" class="mt-2 border-t border-stroke-divider pt-1.5">
          <p class="mb-1 flex items-center gap-1 text-caption-sm text-fg-tertiary">
            <Link2 class="size-3" />
            <span>{{ t("spaces.publishing.sources.relatedNodes") }}</span>
          </p>
          <div class="flex flex-wrap gap-1">
            <UiButton
              v-for="linked in item.node.linkedNodes.slice(0, 4)"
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
  </section>
</template>
