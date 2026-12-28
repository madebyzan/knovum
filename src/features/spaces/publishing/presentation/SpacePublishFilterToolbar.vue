<script setup lang="ts">
import { ChevronDown, Clock3, Layers } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiDropdownMenu from "../../../../shared/ui/UiDropdownMenu.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiSearchInput from "../../../../shared/ui/UiSearchInput.vue";
import { PUBLISH_PLATFORM_LABEL_KEYS } from "../publish-labels";
import type {
  PublishCenterStatusFilter,
  PublishCenterViewMode,
  PublishSpaceOption,
} from "../use-publish-center";

const query = defineModel<string>("query", { required: true });
const statusFilter = defineModel<PublishCenterStatusFilter>("statusFilter", { required: true });
const platformFilter = defineModel<SocialPlatformId | "all">("platformFilter", { required: true });
const scopeSpaceId = defineModel<string | null>("scopeSpaceId", { required: true });
const viewMode = defineModel<PublishCenterViewMode>("viewMode", { required: true });

const props = defineProps<{
  availablePlatforms: readonly SocialPlatformId[];
  availableSpaces: readonly PublishSpaceOption[];
  lockedToSpace?: boolean;
}>();

const { t } = useI18n();

const STATUS_LABEL_KEYS: Record<PublishCenterStatusFilter, string> = {
  all: "spaces.publishing.center.filters.all",
  published: "spaces.publishing.statuses.published",
  scheduled: "spaces.publishing.statuses.scheduled",
  pending: "spaces.publishing.center.filters.pending",
  failed: "spaces.publishing.statuses.failed",
};

const statusMenuItems = computed(() =>
  (Object.keys(STATUS_LABEL_KEYS) as PublishCenterStatusFilter[]).map((key) => ({
    label: t(STATUS_LABEL_KEYS[key]),
    checked: statusFilter.value === key,
    onSelect: () => {
      statusFilter.value = key;
    },
  })),
);

const platformMenuItems = computed(() => [
  {
    label: t("spaces.publishing.center.filters.allPlatforms"),
    checked: platformFilter.value === "all",
    onSelect: () => {
      platformFilter.value = "all";
    },
  },
  ...props.availablePlatforms.map((pid) => ({
    label: t(PUBLISH_PLATFORM_LABEL_KEYS[pid]),
    checked: platformFilter.value === pid,
    onSelect: () => {
      platformFilter.value = pid;
    },
  })),
]);

const spaceMenuItems = computed(() => [
  {
    label: t("spaces.publishing.center.scope.allSpaces"),
    checked: scopeSpaceId.value === null,
    onSelect: () => {
      scopeSpaceId.value = null;
    },
  },
  ...props.availableSpaces.map((space) => ({
    label: space.title,
    checked: scopeSpaceId.value === space.id,
    onSelect: () => {
      scopeSpaceId.value = space.id;
    },
  })),
]);

const activeSpaceLabel = computed(() => {
  if (!scopeSpaceId.value) return t("spaces.publishing.center.scope.allSpaces");
  return (
    props.availableSpaces.find((s) => s.id === scopeSpaceId.value)?.title ??
    t("spaces.publishing.center.scope.allSpaces")
  );
});

const activePlatformLabel = computed(() =>
  platformFilter.value === "all"
    ? t("spaces.publishing.center.filters.allPlatforms")
    : t(PUBLISH_PLATFORM_LABEL_KEYS[platformFilter.value]),
);

function toggleViewMode() {
  viewMode.value = viewMode.value === "grouped" ? "timeline" : "grouped";
}
</script>

<template>
  <div
    class="flex h-10 shrink-0 items-center gap-1.5 border-b border-stroke-divider bg-surface-panel/60 px-3"
  >
    <UiSearchInput
      v-model="query"
      size="sm"
      class="min-w-0 flex-1"
      :label="t('spaces.publishing.center.searchPlaceholder')"
      :placeholder="t('spaces.publishing.center.searchPlaceholder')"
    />

    <UiDropdownMenu :items="statusMenuItems" align="end">
      <template #trigger>
        <UiButton
          size="sm"
          variant="ghost"
          class="shrink-0 gap-1 px-2 text-caption-sm"
          :class="statusFilter !== 'all' && 'bg-surface-control text-fg-primary'"
        >
          <span>{{ t(STATUS_LABEL_KEYS[statusFilter]) }}</span>
          <ChevronDown class="size-3 text-fg-tertiary" />
        </UiButton>
      </template>
    </UiDropdownMenu>

    <UiDropdownMenu v-if="availablePlatforms.length > 1" :items="platformMenuItems" align="end">
      <template #trigger>
        <UiButton
          size="sm"
          variant="ghost"
          class="max-w-28 shrink-0 gap-1 px-2 text-caption-sm"
          :class="platformFilter !== 'all' && 'bg-surface-control text-fg-primary'"
        >
          <span class="truncate">{{ activePlatformLabel }}</span>
          <ChevronDown class="size-3 shrink-0 text-fg-tertiary" />
        </UiButton>
      </template>
    </UiDropdownMenu>

    <UiDropdownMenu v-if="!lockedToSpace && availableSpaces.length > 1" :items="spaceMenuItems" align="end">
      <template #trigger>
        <UiButton
          size="sm"
          variant="ghost"
          class="max-w-28 shrink-0 gap-1 px-2 text-caption-sm"
          :class="scopeSpaceId !== null && 'bg-surface-control text-fg-primary'"
        >
          <span class="truncate">{{ activeSpaceLabel }}</span>
          <ChevronDown class="size-3 shrink-0 text-fg-tertiary" />
        </UiButton>
      </template>
    </UiDropdownMenu>

    <UiIconButton
      size="sm"
      tooltip
      :label="
        t(
          viewMode === 'grouped'
            ? 'spaces.publishing.center.views.timeline'
            : 'spaces.publishing.center.views.byContent',
        )
      "
      @click="toggleViewMode"
    >
      <Layers v-if="viewMode === 'grouped'" class="size-3.5" />
      <Clock3 v-else class="size-3.5" />
    </UiIconButton>
  </div>
</template>
