<script setup lang="ts">
import { ArrowDownWideNarrow, ChevronDown } from "@lucide/vue";
import { storeToRefs } from "pinia";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import UiButton from "../../../../shared/ui/UiButton.vue";
import UiDropdownMenu from "../../../../shared/ui/UiDropdownMenu.vue";
import { usePublishCenterStore, type PublishCenterStatusFilter } from "../publish-center-store";
import type { PublishCenterSortKey } from "../publish-grouping";
import { PUBLISH_PLATFORM_LABEL_KEYS } from "../publish-labels";

const SORT_LABEL_KEYS: Record<PublishCenterSortKey, string> = {
  latest: "spaces.publishing.center.sort.latest",
  views: "spaces.publishing.center.sort.views",
  engagement: "spaces.publishing.center.sort.engagement",
};

const center = usePublishCenterStore();
const {
  statusFilter,
  platformFilter,
  scopeSpaceId,
  sortBy,
  kpi,
  driftCount,
  scopedRecords,
  availablePlatforms,
  availableSpaces,
} = storeToRefs(center);
const { t } = useI18n();

const statusTabs = computed(() => {
  const all: Array<{ value: PublishCenterStatusFilter; label: string; count: number }> = [
    { value: "all", label: t("spaces.publishing.center.filters.all"), count: scopedRecords.value.length },
    { value: "published", label: t("spaces.publishing.statuses.published"), count: kpi.value.publishedCount },
    {
      value: "pending",
      label: t("spaces.publishing.center.shortStatuses.pending"),
      count: kpi.value.pendingCount,
    },
    { value: "scheduled", label: t("spaces.publishing.statuses.scheduled"), count: kpi.value.scheduledCount },
    { value: "drift", label: t("spaces.publishing.center.sourceDrift"), count: driftCount.value },
    { value: "failed", label: t("spaces.publishing.statuses.failed"), count: kpi.value.failedCount },
  ];
  return all.filter(
    (tab) =>
      tab.value === "all" || tab.value === "published" || tab.count > 0 || statusFilter.value === tab.value,
  );
});

const platformMenuItems = computed(() => [
  {
    label: t("spaces.publishing.center.filters.allPlatforms"),
    checked: platformFilter.value === "all",
    onSelect: () => (platformFilter.value = "all"),
  },
  ...availablePlatforms.value.map((id) => ({
    label: t(PUBLISH_PLATFORM_LABEL_KEYS[id]),
    checked: platformFilter.value === id,
    onSelect: () => (platformFilter.value = id),
  })),
]);

const spaceMenuItems = computed(() => [
  {
    label: t("spaces.publishing.center.scope.allSpaces"),
    checked: scopeSpaceId.value === null,
    onSelect: () => (scopeSpaceId.value = null),
  },
  ...availableSpaces.value.map((space) => ({
    label: space.title,
    checked: scopeSpaceId.value === space.id,
    onSelect: () => (scopeSpaceId.value = space.id),
  })),
]);

const sortMenuItems = computed(() =>
  (["latest", "views", "engagement"] as const).map((key) => ({
    label: t(SORT_LABEL_KEYS[key]),
    checked: sortBy.value === key,
    onSelect: () => (sortBy.value = key),
  })),
);

const activePlatformLabel = computed(() =>
  platformFilter.value === "all"
    ? t("spaces.publishing.center.filters.allPlatforms")
    : t(PUBLISH_PLATFORM_LABEL_KEYS[platformFilter.value]),
);

const activeSpaceLabel = computed(() =>
  scopeSpaceId.value
    ? (availableSpaces.value.find((s) => s.id === scopeSpaceId.value)?.title ??
      t("spaces.publishing.center.scope.allSpaces"))
    : t("spaces.publishing.center.scope.allSpaces"),
);
</script>

<template>
  <div
    class="sticky top-0 z-10 flex h-10 shrink-0 items-center justify-between gap-2 border-b border-stroke-divider bg-surface-panel/90 px-5 backdrop-blur-xs select-none"
  >
    <div role="tablist" class="flex h-full min-w-0 items-center gap-4 overflow-x-auto">
      <button
        v-for="tab in statusTabs"
        :key="tab.value"
        type="button"
        role="tab"
        :aria-selected="statusFilter === tab.value"
        class="relative inline-flex h-full shrink-0 items-center gap-1.5 text-caption font-medium transition-colors duration-100"
        :class="statusFilter === tab.value ? 'text-fg-primary' : 'text-fg-tertiary hover:text-fg-primary'"
        @click="statusFilter = tab.value"
      >
        <span>{{ tab.label }}</span>
        <span class="text-caption-sm tabular-nums opacity-70">{{ tab.count }}</span>
        <span
          v-if="statusFilter === tab.value"
          aria-hidden="true"
          class="absolute right-0 bottom-0 left-0 h-[2px] bg-fg-primary"
        />
      </button>
    </div>

    <div class="flex shrink-0 items-center gap-1">
      <UiDropdownMenu v-if="availablePlatforms.length > 1" :items="platformMenuItems" align="end">
        <template #trigger>
          <UiButton
            size="sm"
            variant="ghost"
            class="h-7 max-w-32 gap-1 px-2 text-caption-sm"
            :class="platformFilter !== 'all' && 'text-fg-primary'"
          >
            <span class="truncate">{{ activePlatformLabel }}</span>
            <ChevronDown class="size-3 shrink-0 opacity-60" />
          </UiButton>
        </template>
      </UiDropdownMenu>

      <UiDropdownMenu v-if="availableSpaces.length > 1" :items="spaceMenuItems" align="end">
        <template #trigger>
          <UiButton
            size="sm"
            variant="ghost"
            class="h-7 max-w-32 gap-1 px-2 text-caption-sm"
            :class="scopeSpaceId !== null && 'text-fg-primary'"
          >
            <span class="truncate">{{ activeSpaceLabel }}</span>
            <ChevronDown class="size-3 shrink-0 opacity-60" />
          </UiButton>
        </template>
      </UiDropdownMenu>

      <UiDropdownMenu :items="sortMenuItems" align="end">
        <template #trigger>
          <UiButton size="sm" variant="ghost" class="h-7 gap-1 px-2 text-caption-sm text-fg-secondary">
            <ArrowDownWideNarrow class="size-3 text-fg-tertiary" />
            <span class="hidden @min-[620px]:inline">{{ t(SORT_LABEL_KEYS[sortBy]) }}</span>
          </UiButton>
        </template>
      </UiDropdownMenu>
    </div>
  </div>
</template>
