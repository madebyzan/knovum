<script setup lang="ts">
import { Check, Plus } from "@lucide/vue";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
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
const containerRef = ref<HTMLElement | null>(null);
const containerWidth = ref(640);
let observer: ResizeObserver | null = null;

const chinaPlatforms = listPlatformsByRegion("china");
const internationalPlatforms = listPlatformsByRegion("international");

onMounted(() => {
  if (!containerRef.value) return;
  containerWidth.value = containerRef.value.clientWidth || 640;
  observer = new ResizeObserver((entries) => {
    const first = entries[0];
    if (first) containerWidth.value = first.contentRect.width;
  });
  observer.observe(containerRef.value);
});

onBeforeUnmount(() => {
  observer?.disconnect();
  observer = null;
});

const maxVisibleTabs = computed(() => {
  const usable = Math.max(120, containerWidth.value - 84);
  return Math.max(1, Math.floor(usable / 98));
});

const visibleTabs = computed<SocialPlatformId[]>(() => {
  if (props.selected.length <= maxVisibleTabs.value) return [...props.selected];
  const slice = props.selected.slice(0, maxVisibleTabs.value);
  if (!slice.includes(props.activePlatform) && props.selected.includes(props.activePlatform)) {
    slice[slice.length - 1] = props.activePlatform;
  }
  return slice;
});

const overflowTabs = computed<SocialPlatformId[]>(() => {
  const visible = new Set(visibleTabs.value);
  return props.selected.filter((id) => !visible.has(id));
});

const overflowStatusDot = computed<"error" | "warning" | null>(() => {
  let hasWarning = false;
  for (const id of overflowTabs.value) {
    const counts = props.issueCounts[id];
    if (counts && counts.errors > 0) return "error";
    if (counts && counts.warnings > 0) hasWarning = true;
  }
  return hasWarning ? "warning" : null;
});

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

function handlePickerClick(id: SocialPlatformId) {
  if (isSelected(id)) {
    emit("selectPlatform", id);
    pickerOpen.value = false;
    return;
  }
  emit("togglePlatform", id);
  emit("selectPlatform", id);
}
</script>

<template>
  <div ref="containerRef" class="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
    <div
      role="tablist"
      :aria-label="t('spaces.publishing.platforms.title')"
      class="inline-flex min-w-0 items-center gap-0.5 rounded-lg bg-surface-control/75 p-0.5"
    >
      <button
        v-for="id in visibleTabs"
        :key="id"
        type="button"
        role="tab"
        :aria-selected="activePlatform === id"
        class="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[7px] px-2.5 text-caption whitespace-nowrap transition-all duration-150 ease-standard"
        :class="
          activePlatform === id
            ? 'bg-surface-raised font-medium text-fg-primary shadow-control ring-1 ring-stroke-divider/60'
            : 'text-fg-secondary hover:text-fg-primary'
        "
        @click="emit('selectPlatform', id)"
      >
        <SpacePublishPlatformMark
          :platform-id="id"
          class="size-3.5 transition-transform duration-150 ease-standard"
          :class="activePlatform === id ? 'scale-[1.04] opacity-100' : 'opacity-90'"
        />
        <span>{{ t(platformLabelKey(id)) }}</span>
        <span
          v-if="statusDotClass(id)"
          class="size-1.5 shrink-0 rounded-full"
          :class="statusDotClass(id)"
        />
      </button>
    </div>

    <UiPopover v-model:open="pickerOpen" align="start" class="w-72 p-2">
      <template #trigger>
        <div class="flex shrink-0 items-center gap-1">
          <button
            v-if="overflowTabs.length > 0"
            type="button"
            class="inline-flex h-7 items-center gap-1 rounded-md bg-surface-control px-2 text-caption font-medium text-fg-secondary tabular-nums transition-colors duration-120 hover:bg-surface-control-hover hover:text-fg-primary"
            :title="t('spaces.publishing.platforms.manage')"
          >
            <span>+{{ overflowTabs.length }}</span>
            <span
              v-if="overflowStatusDot"
              class="size-1.5 rounded-full"
              :class="overflowStatusDot === 'error' ? 'bg-fg-danger' : 'bg-fg-warning'"
            />
          </button>

          <button
            type="button"
            class="grid size-7 shrink-0 place-items-center rounded-md text-fg-tertiary transition-colors duration-120 hover:bg-surface-control-hover hover:text-fg-primary"
            :aria-label="t('spaces.publishing.platforms.add')"
            :title="t('spaces.publishing.platforms.add')"
          >
            <Plus class="size-3.5" :stroke-width="1.65" />
          </button>
        </div>
      </template>

      <div class="space-y-2.5">
        <div
          v-for="group in [
            { key: 'china', label: t('spaces.publishing.platforms.china'), list: chinaPlatforms },
            {
              key: 'international',
              label: t('spaces.publishing.platforms.international'),
              list: internationalPlatforms,
            },
          ]"
          :key="group.key"
        >
          <p class="px-2 pb-1 text-caption-sm font-medium text-fg-tertiary">{{ group.label }}</p>
          <div class="space-y-0.5">
            <div
              v-for="spec in group.list"
              :key="spec.id"
              class="flex items-center justify-between gap-1 rounded-md px-2 py-1.5 text-caption transition-colors duration-120 hover:bg-surface-control-hover"
              :class="activePlatform === spec.id ? 'bg-surface-selected/60 text-fg-primary' : 'text-fg-secondary'"
            >
              <button
                type="button"
                class="flex min-w-0 flex-1 items-center gap-2 text-left"
                @click="handlePickerClick(spec.id)"
              >
                <SpacePublishPlatformMark :platform-id="spec.id" class="size-4" />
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
                    : 'text-fg-tertiary hover:bg-surface-control hover:text-fg-primary'
                "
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
  </div>
</template>
