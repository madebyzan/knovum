<script setup lang="ts">
import { Check, LoaderCircle, Plus, X } from "@lucide/vue";
import { useRafFn, useResizeObserver } from "@vueuse/core";
import { computed, nextTick, onMounted, ref, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { PublishJobUpdate } from "../../../../shared/contracts/generated/spaces/PublishJobUpdate";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import UiPopover from "../../../../shared/ui/UiPopover.vue";
import UiTooltip from "../../../../shared/ui/UiTooltip.vue";
import { listPlatformsByRegion } from "../destinations/catalog";
import {
  isPublishStatusInFlight,
  isPublishStatusSuccess,
  isSelfNamedPlatformMark,
  platformLabelKey,
} from "../publish-labels";
import SpacePublishPlatformMark from "./SpacePublishPlatformMark.vue";

interface IndicatorMetrics {
  readonly x: number;
  readonly width: number;
}

const props = defineProps<{
  selected: readonly SocialPlatformId[];
  activePlatform: SocialPlatformId;
  issueCounts: Record<string, { errors: number; warnings: number }>;
  generatingPlatforms: readonly SocialPlatformId[];
  aiGeneratedPlatforms: readonly SocialPlatformId[];
  liveUpdatesByPlatform: Partial<Record<SocialPlatformId, PublishJobUpdate>>;
}>();

const emit = defineEmits<{
  togglePlatform: [platformId: SocialPlatformId];
  selectPlatform: [platformId: SocialPlatformId];
}>();

const { t } = useI18n();
const navRef = useTemplateRef<HTMLElement>("navRef");
const pickerOpen = ref(false);
const platformGroups = [
  { key: "international", items: listPlatformsByRegion("international") },
  { key: "china", items: listPlatformsByRegion("china") },
];
const tabEls = new Map<SocialPlatformId, HTMLElement>();
const activeMetrics = shallowRef<IndicatorMetrics | null>(null);
const activeReady = shallowRef(false);

const enableActiveGlide = useRafFn(
  () => {
    activeReady.value = true;
  },
  { immediate: false, once: true },
);

const generatingSet = computed(() => new Set(props.generatingPlatforms));
const aiAdaptedSet = computed(() => new Set(props.aiGeneratedPlatforms));
const selectedSet = computed(() => new Set(props.selected));

function setTabRef(id: SocialPlatformId, el: unknown) {
  if (el instanceof HTMLElement) tabEls.set(id, el);
  else tabEls.delete(id);
}

function syncActiveIndicator() {
  const el = tabEls.get(props.activePlatform);
  activeMetrics.value = el ? { x: el.offsetLeft, width: el.offsetWidth } : null;
}

useResizeObserver(navRef, syncActiveIndicator);

type PlatformBadgeKind = "generating" | "running" | "done" | "error" | "warning" | "adapted" | null;

function resolveLiveBadge(status: PublishJobUpdate["status"]): PlatformBadgeKind {
  if (isPublishStatusInFlight(status)) return "running";
  if (status === "failed") return "error";
  if (isPublishStatusSuccess(status)) return "done";
  return status === "partial_filled" ? "warning" : null;
}

function resolveBadge(id: SocialPlatformId): PlatformBadgeKind {
  if (generatingSet.value.has(id)) return "generating";
  const live = props.liveUpdatesByPlatform[id];
  const liveBadge = live ? resolveLiveBadge(live.status) : null;
  if (liveBadge) return liveBadge;
  const counts = props.issueCounts[id];
  if (counts?.errors) return "error";
  if (counts?.warnings) return "warning";
  return aiAdaptedSet.value.has(id) ? "adapted" : null;
}

const activePillStyle = computed(() => {
  const m = activeMetrics.value;
  return m ? { left: `${m.x}px`, width: `${m.width}px` } : undefined;
});

onMounted(async () => {
  await nextTick();
  syncActiveIndicator();
  enableActiveGlide.resume();
});

watch(
  () => [props.activePlatform, props.selected.join(",")] as const,
  async () => {
    await nextTick();
    syncActiveIndicator();
  },
);
</script>

<template>
  <div class="flex min-w-0 items-center gap-1.5 select-none">
    <nav
      ref="navRef"
      role="tablist"
      :aria-label="t('spaces.publishing.platforms.title')"
      class="relative scrollbar-none flex min-w-0 items-center gap-1 overflow-x-auto py-0.5"
    >
      <span
        aria-hidden="true"
        class="pointer-events-none absolute top-0.5 bottom-0.5 left-0 z-1 rounded-lg"
        :class="[
          activeMetrics ? 'bg-surface-raised shadow-xs ring-1 ring-stroke-default/80 ring-inset' : '',
          activeReady ? 'platform-active-pill' : '',
        ]"
        :style="activePillStyle"
      />

      <TransitionGroup name="platform-tab">
        <div
          v-for="id in selected"
          :key="id"
          :ref="(el) => setTabRef(id, el)"
          class="group/tab relative z-10 inline-flex h-7.5 shrink-0 items-center rounded-lg transition-colors duration-140"
          :class="activePlatform === id ? '' : 'hover:bg-surface-control/70'"
        >
          <button
            type="button"
            role="tab"
            :aria-selected="activePlatform === id"
            :aria-label="t(platformLabelKey(id))"
            class="inline-flex h-full items-center gap-1.5 rounded-lg pl-2.5 text-caption outline-none focus-visible:ring-2 focus-visible:ring-stroke-focus"
            :class="[
              activePlatform === id
                ? 'font-medium text-fg-primary'
                : 'text-fg-secondary hover:text-fg-primary',
              selected.length > 1 ? 'pr-1' : 'pr-2.5',
            ]"
            @click="emit('selectPlatform', id)"
          >
            <SpacePublishPlatformMark :platform-id="id" class="size-3.5 shrink-0" />
            <span v-if="!isSelfNamedPlatformMark(id)" class="whitespace-nowrap">
              {{ t(platformLabelKey(id)) }}
            </span>

            <LoaderCircle
              v-if="resolveBadge(id) === 'generating'"
              class="size-3 shrink-0 animate-spin text-fg-accent"
              :stroke-width="2"
            />
            <span
              v-else-if="resolveBadge(id) === 'running'"
              aria-hidden="true"
              class="size-1.5 shrink-0 animate-pulse rounded-full bg-fg-accent"
            />
            <Check
              v-else-if="resolveBadge(id) === 'done'"
              class="size-3 shrink-0 text-fg-success"
              :stroke-width="2.2"
            />
            <span
              v-else-if="resolveBadge(id) === 'error'"
              aria-hidden="true"
              class="size-1.5 shrink-0 rounded-full bg-fg-danger"
            />
            <span
              v-else-if="resolveBadge(id) === 'warning'"
              aria-hidden="true"
              class="size-1.5 shrink-0 rounded-full bg-fg-warning"
            />
            <span
              v-else-if="resolveBadge(id) === 'adapted'"
              aria-hidden="true"
              class="size-1.5 shrink-0 rounded-full bg-fg-accent/55"
            />
          </button>

          <button
            v-if="selected.length > 1"
            type="button"
            :aria-label="
              t('spaces.publishing.platforms.removePlatform', { platform: t(platformLabelKey(id)) })
            "
            class="mr-1 grid size-4 shrink-0 place-items-center rounded text-fg-tertiary opacity-0 transition-opacity duration-120 outline-none group-focus-within/tab:opacity-100 group-hover/tab:opacity-100 hover:bg-surface-control-hover hover:text-fg-primary focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-stroke-focus"
            @click="emit('togglePlatform', id)"
          >
            <X class="size-2.5" :stroke-width="2" />
          </button>
        </div>
      </TransitionGroup>
    </nav>

    <UiPopover v-model:open="pickerOpen" align="start" class="w-72 space-y-2.5 p-2.5">
      <template #trigger>
        <UiTooltip :text="t('spaces.publishing.platforms.manageTitle')" side="bottom" :disabled="pickerOpen">
          <button
            type="button"
            class="inline-flex h-7.5 shrink-0 items-center gap-1 rounded-lg border border-dashed border-stroke-default/80 px-2 text-caption-sm font-medium text-fg-tertiary transition-colors duration-120 outline-none hover:border-stroke-strong hover:bg-surface-control-hover hover:text-fg-primary focus-visible:ring-2 focus-visible:ring-stroke-focus"
            :class="pickerOpen ? 'border-stroke-strong bg-surface-control text-fg-primary' : ''"
            :aria-label="t('spaces.publishing.platforms.addPlatform')"
          >
            <Plus class="size-3.5 shrink-0" :stroke-width="1.75" />
            <span v-if="selected.length === 1" class="whitespace-nowrap">
              {{ t("spaces.publishing.platforms.addPlatform") }}
            </span>
          </button>
        </UiTooltip>
      </template>

      <div
        v-for="(group, groupIdx) in platformGroups"
        :key="group.key"
        :class="groupIdx > 0 ? 'border-t border-stroke-divider pt-2' : ''"
      >
        <div class="grid grid-cols-2 gap-1">
          <button
            v-for="spec in group.items"
            :key="spec.id"
            type="button"
            :disabled="selectedSet.has(spec.id) && selected.length <= 1"
            class="flex items-center justify-between gap-1.5 rounded-lg px-2 py-1.5 text-left text-caption transition-colors duration-120 outline-none focus-visible:ring-2 focus-visible:ring-stroke-focus disabled:cursor-default"
            :class="
              selectedSet.has(spec.id)
                ? 'bg-surface-control font-medium text-fg-primary ring-1 ring-stroke-strong/70 ring-inset'
                : 'text-fg-secondary hover:bg-surface-control-hover hover:text-fg-primary'
            "
            @click="emit('togglePlatform', spec.id)"
          >
            <span class="flex min-w-0 items-center gap-1.5">
              <SpacePublishPlatformMark
                :platform-id="spec.id"
                :monochrome="!selectedSet.has(spec.id)"
                class="size-3.5 shrink-0"
              />
              <span class="truncate">{{ t(platformLabelKey(spec.id)) }}</span>
            </span>
            <Check
              v-if="selectedSet.has(spec.id)"
              class="size-3.5 shrink-0 text-fg-primary"
              :stroke-width="2"
            />
          </button>
        </div>
      </div>
    </UiPopover>
  </div>
</template>

<style scoped>
.platform-active-pill {
  transition:
    left 220ms cubic-bezier(0.22, 1, 0.36, 1),
    width 220ms cubic-bezier(0.22, 1, 0.36, 1);
}
.platform-tab-enter-active,
.platform-tab-leave-active {
  transition:
    opacity 150ms var(--ease-standard),
    transform 150ms var(--ease-standard);
}
.platform-tab-enter-from,
.platform-tab-leave-to {
  opacity: 0;
  transform: scale(0.94);
}
@media (prefers-reduced-motion: reduce) {
  .platform-active-pill,
  .platform-tab-enter-active,
  .platform-tab-leave-active {
    transition: none;
  }
}
</style>
