<script setup lang="ts">
import { RotateCw } from "@lucide/vue";
import { observeElementRect, useVirtualizer, type Rect, type Virtualizer } from "@tanstack/vue-virtual";
import { computed, useTemplateRef, watch, type ComponentPublicInstance } from "vue";
import { useI18n } from "vue-i18n";

import UiButton from "../../../../shared/ui/UiButton.vue";
import UiCheckbox from "../../../../shared/ui/UiCheckbox.vue";
import UiDialog from "../../../../shared/ui/UiDialog.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiShimmerText from "../../../../shared/ui/UiShimmerText.vue";
import UiSkeleton from "../../../../shared/ui/UiSkeleton.vue";
import SpaceInboxTriageSuggestion from "./SpaceInboxTriageSuggestion.vue";
import { useInboxTriageSession } from "./use-inbox-triage-session";

const ESTIMATED_ROW_HEIGHT_PX = 60;
const VIRTUAL_OVERSCAN_COUNT = 6;
const INITIAL_VIEWPORT_RECT = { width: 680, height: 420 };
const LOADING_SKELETON_ROWS = 4;

function observeNonEmptyElementRect(
  instance: Virtualizer<HTMLDivElement, Element>,
  callback: (rect: Rect) => void,
) {
  return observeElementRect(instance, (rect) => {
    if (rect.height > 0) callback(rect);
  });
}

const open = defineModel<boolean>("open", { required: true });

const { t } = useI18n();
const session = useInboxTriageSession(open);
const scroller = useTemplateRef<HTMLDivElement>("scroller");

const virtualizer = useVirtualizer<HTMLDivElement, Element>(
  computed(() => ({
    count: session.suggestions.value.length,
    getScrollElement: () => scroller.value,
    getItemKey: (index: number) => session.suggestions.value[index]?.nodeId ?? index,
    estimateSize: () => ESTIMATED_ROW_HEIGHT_PX,
    overscan: VIRTUAL_OVERSCAN_COUNT,
    initialRect: INITIAL_VIEWPORT_RECT,
    observeElementRect: observeNonEmptyElementRect,
  })),
);

const virtualRows = computed(() =>
  virtualizer.value.getVirtualItems().flatMap((virtualItem) => {
    const suggestion = session.suggestions.value[virtualItem.index];
    return suggestion ? [{ virtualItem, suggestion }] : [];
  }),
);
const paddingTopPx = computed(() => virtualRows.value[0]?.virtualItem.start ?? 0);
const paddingBottomPx = computed(() => {
  const last = virtualRows.value.at(-1)?.virtualItem;
  return last ? Math.max(0, virtualizer.value.getTotalSize() - last.end) : 0;
});

watch(
  virtualRows,
  (rows) => {
    const first = rows[0]?.virtualItem.index;
    const last = rows.at(-1)?.virtualItem.index;
    if (first !== undefined && last !== undefined) {
      session.setVisibleRange(first, last);
    }
  },
  { immediate: true },
);

watch(
  [() => session.suggestions.value.length, scroller],
  () => {
    const element = scroller.value;
    if (element && element.scrollTop === 0 && virtualizer.value.scrollOffset) {
      virtualizer.value.scrollOffset = 0;
    }
    virtualizer.value.measure();
  },
  { flush: "post" },
);

function measureRow(target: Element | ComponentPublicInstance | null) {
  if (!(target instanceof HTMLElement) || target.offsetHeight === 0) return;
  virtualizer.value.measureElement(target);
}
</script>

<template>
  <UiDialog
    v-model:open="open"
    size="wide"
    body-class="p-0 overflow-hidden"
    :title="t('spaces.inboxTriage.title')"
    :description="t('spaces.inboxTriage.description')"
  >
    <template #actions>
      <UiIconButton
        v-if="!session.loadingDestinations.value && session.destinations.value.length"
        :label="t('spaces.inboxTriage.refresh')"
        :disabled="session.loadingDestinations.value || session.filing.value"
        tooltip
        tooltip-side="bottom"
        size="sm"
        @click="session.refresh"
      >
        <RotateCw class="size-3.5" :stroke-width="1.6" />
      </UiIconButton>
    </template>

    <div data-testid="inbox-triage-dialog" class="border-t border-stroke-divider">
      <div v-if="session.loadingDestinations.value" class="divide-y divide-stroke-divider">
        <div v-for="index in LOADING_SKELETON_ROWS" :key="index" class="flex items-center gap-3 px-4 py-2.5">
          <UiSkeleton class="size-4 shrink-0" rounded="sm" :delay-ms="(index - 1) * 45" />
          <UiSkeleton class="size-9 shrink-0" rounded="md" :delay-ms="(index - 1) * 45 + 20" />
          <div class="min-w-0 flex-1 space-y-1.5">
            <UiSkeleton class="h-3.5 w-48" rounded="sm" :delay-ms="(index - 1) * 45 + 40" />
            <UiSkeleton class="h-3 w-32" rounded="sm" :delay-ms="(index - 1) * 45 + 60" />
          </div>
          <UiSkeleton class="h-7 w-36 shrink-0" rounded="md" :delay-ms="(index - 1) * 45 + 80" />
          <div class="size-7 shrink-0" aria-hidden="true" />
        </div>
      </div>

      <div
        v-else-if="!session.destinations.value.length"
        class="flex items-center justify-center px-6 py-12 text-caption text-fg-tertiary"
      >
        {{ t("spaces.inboxTriage.noSpaces") }}
      </div>

      <div
        v-else-if="!session.suggestions.value.length"
        class="flex items-center justify-center px-6 py-12 text-caption text-fg-tertiary"
      >
        {{ t("spaces.inboxTriage.empty") }}
      </div>

      <div
        v-else
        ref="scroller"
        class="max-h-[min(56vh,420px)] overflow-x-hidden overflow-y-auto overscroll-contain"
      >
        <div
          class="w-full divide-y divide-stroke-divider"
          :style="{ paddingTop: `${paddingTopPx}px`, paddingBottom: `${paddingBottomPx}px` }"
        >
          <div
            v-for="{ virtualItem, suggestion } in virtualRows"
            :key="String(virtualItem.key)"
            :ref="measureRow"
            :data-index="virtualItem.index"
            class="w-full"
          >
            <SpaceInboxTriageSuggestion
              :suggestion="suggestion"
              :preview-url="session.previewUrlFor(suggestion.nodeId)"
              :destination-options="session.destinationOptions.value"
              :disabled="session.filing.value"
              @update-selected="session.setSelected(suggestion.nodeId, $event)"
              @update-target-space="session.setTargetSpace(suggestion.nodeId, $event)"
              @update-attach-relation="session.setAttachRelation(suggestion.nodeId, $event)"
              @file="session.fileSuggestions([suggestion])"
            />
          </div>
        </div>
      </div>
    </div>

    <template v-if="session.loadingDestinations.value || session.suggestions.value.length" #footer>
      <div class="flex w-full items-center justify-between gap-3">
        <UiShimmerText v-if="session.loadingDestinations.value" indicator="bars" class="text-caption">
          {{ t("spaces.inboxTriage.analyzing") }}
        </UiShimmerText>
        <div v-else class="flex min-w-0 items-center gap-3">
          <label
            class="flex shrink-0 cursor-default items-center gap-2 text-caption text-fg-secondary select-none"
          >
            <UiCheckbox
              :model-value="session.allSelected.value"
              :label="t('common.selectAll')"
              :disabled="session.filing.value || !session.selectableSuggestions.value.length"
              class="data-[state=checked]:border-stroke-contrast data-[state=checked]:bg-surface-inverse data-[state=checked]:text-fg-inverse"
              @update:model-value="session.setAllSelected($event)"
            />
            <span class="tabular-nums">
              {{
                t(
                  "spaces.inboxTriage.selectedCount",
                  { count: session.selectedSuggestions.value.length },
                  session.selectedSuggestions.value.length,
                )
              }}
            </span>
          </label>
          <UiShimmerText
            v-if="session.matching.value"
            indicator="bars"
            class="truncate text-caption-sm text-fg-tertiary tabular-nums"
          >
            {{
              t("spaces.inboxTriage.matchingProgress", {
                matched: session.matchedCount.value,
                total: session.totalCount.value,
              })
            }}
          </UiShimmerText>
        </div>
        <div class="flex shrink-0 items-center gap-2">
          <UiButton size="sm" variant="ghost" :disabled="session.filing.value" @click="open = false">
            {{ t("common.cancel") }}
          </UiButton>
          <UiButton
            size="sm"
            variant="primary"
            data-testid="inbox-triage-file-selected"
            :disabled="
              session.loadingDestinations.value ||
              session.filing.value ||
              session.selectedSuggestions.value.length === 0
            "
            @click="session.fileSuggestions(session.selectedSuggestions.value)"
          >
            {{
              t(
                "spaces.inboxTriage.fileSelected",
                { count: session.selectedSuggestions.value.length },
                session.selectedSuggestions.value.length,
              )
            }}
          </UiButton>
        </div>
      </div>
    </template>
  </UiDialog>
</template>
