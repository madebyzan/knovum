<script setup lang="ts">
import { Check, ChevronDown, Plus } from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import UiPopover from "../../../../shared/ui/UiPopover.vue";
import { listPlatformsByRegion } from "../destinations/catalog";
import { platformLabelKey } from "../publish-labels";
import SpacePublishPlatformMark from "./SpacePublishPlatformMark.vue";

const props = defineProps<{
  selected: readonly SocialPlatformId[];
  activePlatform: SocialPlatformId;
  issueCounts: Record<string, { errors: number; warnings: number }>;
}>();

const emit = defineEmits<{
  togglePlatform: [platformId: SocialPlatformId];
  selectPlatform: [platformId: SocialPlatformId];
}>();

const { t } = useI18n();
const pickerOpen = ref(false);

const platformGroups = computed(() => [
  { key: "china", label: t("spaces.publishing.platforms.china"), list: listPlatformsByRegion("china") },
  {
    key: "international",
    label: t("spaces.publishing.platforms.international"),
    list: listPlatformsByRegion("international"),
  },
]);

function isSelected(id: SocialPlatformId): boolean {
  return props.selected.includes(id);
}

function statusDotClass(id: SocialPlatformId): string | null {
  const counts = props.issueCounts[id];
  if (!counts) return null;
  if (counts.errors > 0) return "bg-fg-danger";
  if (counts.warnings > 0) return "bg-fg-warning";
  return null;
}

function handleSelect(id: SocialPlatformId) {
  emit("selectPlatform", id);
  pickerOpen.value = false;
}
</script>

<template>
  <UiPopover v-model:open="pickerOpen" align="start" class="w-72 p-2">
    <template #trigger>
      <button
        type="button"
        class="inline-flex h-8 max-w-64 items-center gap-2 rounded-lg px-2.5 text-caption font-medium text-fg-primary transition-colors duration-120 hover:bg-surface-control-hover"
        :class="pickerOpen ? 'bg-surface-control' : ''"
        :aria-label="t('spaces.publishing.platforms.title')"
      >
        <SpacePublishPlatformMark :platform-id="activePlatform" class="size-4 shrink-0" />
        <span class="truncate">{{ t(platformLabelKey(activePlatform)) }}</span>
        <span
          v-if="statusDotClass(activePlatform)"
          class="size-1.5 shrink-0 rounded-full"
          :class="statusDotClass(activePlatform)"
        />
        <span
          v-if="selected.length > 1"
          class="rounded bg-surface-muted px-1.5 py-px text-caption-sm font-normal text-fg-tertiary tabular-nums"
        >
          {{ selected.length }}
        </span>
        <ChevronDown
          class="size-3.5 shrink-0 text-fg-tertiary transition-transform duration-150"
          :class="pickerOpen ? 'rotate-180' : ''"
          :stroke-width="1.75"
        />
      </button>
    </template>

    <div class="space-y-2.5">
      <div v-for="group in platformGroups" :key="group.key">
        <p class="px-2 pb-1 text-caption-sm font-medium text-fg-tertiary">{{ group.label }}</p>
        <div class="space-y-0.5">
          <div
            v-for="spec in group.list"
            :key="spec.id"
            class="group flex items-center justify-between gap-1 rounded-md px-2 py-1.5 text-caption transition-colors duration-120 hover:bg-surface-control-hover"
            :class="activePlatform === spec.id ? 'bg-surface-selected/60 text-fg-primary' : 'text-fg-secondary'"
          >
            <button
              type="button"
              class="flex min-w-0 flex-1 items-center gap-2 text-left"
              @click="handleSelect(spec.id)"
            >
              <SpacePublishPlatformMark :platform-id="spec.id" class="size-4 shrink-0" />
              <span class="truncate font-medium text-fg-primary">{{ t(platformLabelKey(spec.id)) }}</span>
              <span
                v-if="statusDotClass(spec.id)"
                class="size-1.5 shrink-0 rounded-full"
                :class="statusDotClass(spec.id)"
              />
            </button>

            <button
              type="button"
              class="grid size-5 shrink-0 place-items-center rounded-sm transition-colors"
              :class="
                isSelected(spec.id)
                  ? 'bg-surface-accent/15 text-fg-accent hover:bg-surface-accent/25'
                  : 'text-fg-tertiary opacity-0 group-hover:opacity-100 hover:bg-surface-control hover:text-fg-primary'
              "
              :title="t('spaces.publishing.platforms.manage')"
              :aria-label="t(platformLabelKey(spec.id))"
              :disabled="isSelected(spec.id) && selected.length <= 1"
              @click.stop="emit('togglePlatform', spec.id)"
            >
              <Check v-if="isSelected(spec.id)" class="size-3.5" :stroke-width="2" />
              <Plus v-else class="size-3" :stroke-width="1.8" />
            </button>
          </div>
        </div>
      </div>
    </div>
  </UiPopover>
</template>
