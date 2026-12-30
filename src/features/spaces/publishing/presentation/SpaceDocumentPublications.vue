<script setup lang="ts">
import { ChevronRight, ExternalLink, RefreshCw } from "@lucide/vue";
import { computed, nextTick, ref, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { openExternalUrl } from "../../../../foundation/desktop/opener";
import type { PublishRecord } from "../../../../shared/contracts/generated/spaces/PublishRecord";
import type { SpaceNodeExternalIndicator } from "../../../../shared/contracts/space-node-indicators";
import PublishIcon from "../../../../shared/ui/icons/PublishIcon.vue";
import UiButton from "../../../../shared/ui/UiButton.vue";
import { useSpaceStore } from "../../session/space-store";
import { loadNodePublishRecords } from "../node-publications-query";
import {
  isSelfNamedPlatformMark,
  PUBLISH_PLATFORM_LABEL_KEYS,
  resolvePublishStatusDisplay,
} from "../publish-labels";
import { formatCompactMetric, formatShortDateTime, sumEngagement } from "../publish-metrics-format";
import SpacePublishPlatformMark from "./SpacePublishPlatformMark.vue";

const props = defineProps<{
  spaceId: string;
  nodeId: string;
  indicator: SpaceNodeExternalIndicator | undefined;
}>();

const store = useSpaceStore();
const { t, locale } = useI18n();
const rootRef = useTemplateRef<HTMLElement>("rootRef");
const expanded = shallowRef(false);
const loading = shallowRef(false);
const records = ref<PublishRecord[]>([]);

const totalCount = computed(() => props.indicator?.count ?? 0);

async function loadRecords() {
  if (!props.spaceId || !props.nodeId) return;
  loading.value = true;
  try {
    records.value = await loadNodePublishRecords(props.spaceId, props.nodeId);
  } finally {
    loading.value = false;
  }
}

watch(
  () => [expanded.value, props.spaceId, props.nodeId, props.indicator?.latestActivityAt] as const,
  ([isExpanded]) => {
    if (isExpanded) void loadRecords();
  },
);

async function revealPublications() {
  expanded.value = true;
  await nextTick();
  rootRef.value?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function openWorkbench() {
  if (!props.spaceId) return;
  const title = store.nodeById.get(props.nodeId)?.data.title?.trim() || undefined;
  void store.openPublishTab(props.spaceId, [props.nodeId], title);
}

function openCenter() {
  void store.showSpacePublishing();
}

function openExternal(url: string) {
  void openExternalUrl(url);
}

defineExpose({ revealPublications });
</script>

<template>
  <section
    v-if="totalCount > 0"
    ref="rootRef"
    data-testid="document-publications"
    class="mt-10 border-t border-stroke-divider pt-5 select-none"
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
      <button
        type="button"
        data-testid="document-publications-toggle"
        :aria-expanded="expanded"
        class="group flex items-center gap-2 rounded-md py-1 text-left transition-colors duration-100 ease-standard outline-none hover:text-fg-primary focus-visible:ring-2 focus-visible:ring-stroke-focus"
        @click="expanded = !expanded"
      >
        <ChevronRight
          class="size-3.5 text-fg-tertiary transition-transform duration-150 ease-standard"
          :class="expanded && 'rotate-90'"
          :stroke-width="1.75"
        />
        <PublishIcon class="size-3.5 text-fg-tertiary" :stroke-width="1.6" />
        <span class="text-caption font-medium text-fg-secondary group-hover:text-fg-primary">
          {{ t("spaces.publishing.document.title") }}
        </span>
        <span
          class="rounded-sm bg-surface-control px-1.5 py-px text-caption-sm font-medium text-fg-secondary tabular-nums"
        >
          {{ totalCount }}
        </span>
        <span
          v-if="indicator?.hasDrift"
          class="inline-flex items-center gap-1 rounded-full bg-surface-warning-subtle px-2 py-px text-caption-sm font-medium text-fg-warning"
        >
          <RefreshCw class="size-2.5" />
          <span>{{ t("spaces.publishing.center.sourceDrift") }}</span>
        </span>
      </button>

      <div class="flex items-center gap-1">
        <UiButton size="sm" variant="ghost" @click="openCenter">
          <span>{{ t("spaces.publishing.document.openCenter") }}</span>
        </UiButton>
        <UiButton size="sm" variant="secondary" @click="openWorkbench">
          <span>{{ t("spaces.publishing.center.actions.publishMore") }}</span>
          <PublishIcon class="size-3.5" :stroke-width="1.6" />
        </UiButton>
      </div>
    </div>

    <div v-if="expanded" class="mt-3">
      <div
        v-if="records.length > 0"
        class="divide-y divide-stroke-divider overflow-hidden rounded-panel border border-stroke-divider bg-surface-raised"
      >
        <div
          v-for="record in records"
          :key="record.id"
          class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 transition-colors hover:bg-surface-muted/50"
        >
          <div class="flex min-w-0 items-center gap-2.5">
            <SpacePublishPlatformMark :platform-id="record.platformId" class="size-4 shrink-0" />
            <div class="min-w-0">
              <div class="flex items-center gap-1.5">
                <span
                  class="text-caption font-medium text-fg-primary"
                  :class="isSelfNamedPlatformMark(record.platformId) && 'sr-only'"
                >
                  {{ t(PUBLISH_PLATFORM_LABEL_KEYS[record.platformId]) }}
                </span>
                <span
                  class="inline-flex items-center gap-1 rounded-full px-1.5 py-px text-caption-sm font-medium"
                  :class="resolvePublishStatusDisplay(record.status).badgeClass"
                >
                  <span
                    class="size-1.5 rounded-full"
                    :class="resolvePublishStatusDisplay(record.status).dotClass"
                  />
                  <span>{{ t(resolvePublishStatusDisplay(record.status).labelKey) }}</span>
                </span>
              </div>
              <p class="text-caption-sm text-fg-tertiary tabular-nums">
                {{ formatShortDateTime(record.scheduledAt ?? record.publishedAt ?? record.updatedAt) }}
              </p>
            </div>
          </div>

          <div class="flex items-center gap-3 text-caption-sm text-fg-secondary tabular-nums">
            <template v-if="record.latestMetrics">
              <span>
                {{
                  t("spaces.publishing.center.groupViews", {
                    count: formatCompactMetric(record.latestMetrics.views, locale),
                  })
                }}
              </span>
              <span>
                {{
                  t("spaces.publishing.center.groupEngagement", {
                    count: formatCompactMetric(sumEngagement(record.latestMetrics), locale),
                  })
                }}
              </span>
            </template>
            <UiButton
              v-if="record.externalUrl"
              size="sm"
              variant="ghost"
              @click="openExternal(record.externalUrl)"
            >
              <ExternalLink class="size-3.5" />
              <span>{{ t("spaces.publishing.history.openPost") }}</span>
            </UiButton>
          </div>
        </div>
      </div>

      <p v-else-if="!loading" class="py-2 text-caption text-fg-tertiary">
        {{ t("spaces.publishing.history.empty") }}
      </p>
    </div>
  </section>
</template>
