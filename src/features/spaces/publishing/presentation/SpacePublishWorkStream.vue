<script setup lang="ts">
import { useI18n } from "vue-i18n";

import type { PublishRecord } from "../../../../shared/contracts/generated/spaces/PublishRecord";
import { computeEngagementRate, formatPercent } from "../publish-analytics";
import type { PublishContentGroup } from "../publish-grouping";
import {
  isSelfNamedPlatformMark,
  PUBLISH_PLATFORM_LABEL_KEYS,
  resolvePublishStatusDisplay,
} from "../publish-labels";
import { formatCompactMetric, formatMetricDelta, formatShortDateTime } from "../publish-metrics-format";
import SpacePublishPlatformMark from "./SpacePublishPlatformMark.vue";

const props = defineProps<{
  groups: readonly PublishContentGroup[];
  activeGroupKey: string | null;
  selectedRecordId: string | null;
}>();

const emit = defineEmits<{
  selectGroup: [group: PublishContentGroup];
  selectRecord: [group: PublishContentGroup, record: PublishRecord];
}>();

const { t, locale } = useI18n();

function groupViewsDelta(group: PublishContentGroup): string | null {
  let delta = 0;
  for (const r of group.latestRecords) {
    if (r.latestMetrics?.viewsDelta && r.latestMetrics.viewsDelta > 0) delta += r.latestMetrics.viewsDelta;
  }
  return delta > 0 ? formatMetricDelta(delta, locale.value) : null;
}

function groupHasMetrics(group: PublishContentGroup): boolean {
  return group.latestRecords.some((r) => r.latestMetrics !== null);
}

function recordChipDetail(record: PublishRecord): { text: string; toneClass: string } | null {
  const views = record.latestMetrics?.views;
  if (views !== null && views !== undefined) {
    return { text: formatCompactMetric(views, locale.value), toneClass: "text-fg-tertiary" };
  }
  if (record.status === "published") return null;
  const meta = resolvePublishStatusDisplay(record.status);
  return { text: t(meta.labelKey), toneClass: meta.textClass };
}

function showDividerBelow(index: number): boolean {
  const current = props.groups[index];
  const next = props.groups[index + 1];
  if (!current) return false;
  if (current.key === props.activeGroupKey) return false;
  if (next && next.key === props.activeGroupKey) return false;
  return true;
}
</script>

<template>
  <div data-testid="publish-work-stream" class="space-y-1 px-3 py-2">
    <template v-for="(group, index) in groups" :key="group.key">
      <article
        data-testid="publish-content-group"
        role="button"
        tabindex="0"
        class="cursor-pointer rounded-lg px-3.5 py-3 text-left transition-colors duration-100 outline-none focus-visible:ring-1 focus-visible:ring-stroke-focus"
        :class="activeGroupKey === group.key ? 'bg-surface-control/55' : 'hover:bg-surface-muted/85'"
        @click="emit('selectGroup', group)"
        @keydown.enter.prevent="emit('selectGroup', group)"
        @keydown.space.prevent="emit('selectGroup', group)"
      >
        <div class="flex items-start justify-between gap-6">
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2">
              <h3 class="truncate text-body-lg font-medium text-fg-primary">
                {{ group.title }}
              </h3>
              <span
                v-if="group.hasSourceDrift"
                class="size-1.5 shrink-0 rounded-full bg-fg-warning"
                :title="t('spaces.publishing.center.sourceDrift')"
              />
            </div>

            <div class="mt-0.5 flex items-center gap-2.5 text-caption-sm text-fg-tertiary">
              <span v-if="group.spaceTitle" class="truncate">{{ group.spaceTitle }}</span>
              <span class="shrink-0 tabular-nums">{{ formatShortDateTime(group.latestActivityAt) }}</span>
            </div>
          </div>

          <div v-if="groupHasMetrics(group)" class="flex shrink-0 items-baseline gap-4 pt-0.5 tabular-nums">
            <div class="flex items-baseline gap-1">
              <span class="text-body-lg font-semibold text-fg-primary">
                {{ formatCompactMetric(group.totalViews, locale) }}
              </span>
              <span class="text-caption-sm text-fg-tertiary">
                {{ t("spaces.publishing.center.metrics.views") }}
              </span>
              <span v-if="groupViewsDelta(group)" class="text-caption-sm font-medium text-fg-success">
                {{ groupViewsDelta(group) }}
              </span>
            </div>

            <div class="flex items-baseline gap-1">
              <span class="text-label font-medium text-fg-secondary">
                {{ formatCompactMetric(group.totalEngagement, locale) }}
              </span>
              <span class="text-caption-sm text-fg-tertiary">
                {{ t("spaces.publishing.center.columns.engagement") }}
              </span>
            </div>

            <span
              v-if="group.totalViews > 0"
              class="hidden text-caption-sm text-fg-tertiary @min-[680px]:inline"
            >
              {{ formatPercent(computeEngagementRate(group.totalViews, group.totalEngagement)) }}
            </span>
          </div>
        </div>

        <div class="mt-2.5 flex flex-wrap items-center gap-1.5">
          <button
            v-for="record in group.latestRecords"
            :key="record.id"
            type="button"
            :title="
              isSelfNamedPlatformMark(record.platformId)
                ? t(PUBLISH_PLATFORM_LABEL_KEYS[record.platformId])
                : undefined
            "
            class="inline-flex h-6 items-center gap-1.5 rounded-md border px-2 text-caption-sm transition-colors duration-100"
            :class="
              selectedRecordId === record.id
                ? 'border-stroke-default bg-surface-raised font-medium text-fg-primary'
                : 'border-stroke-divider bg-surface-canvas/80 text-fg-secondary hover:border-stroke-default hover:bg-surface-raised hover:text-fg-primary'
            "
            @click.stop="emit('selectRecord', group, record)"
          >
            <SpacePublishPlatformMark :platform-id="record.platformId" class="size-3.5 shrink-0" />
            <span :class="isSelfNamedPlatformMark(record.platformId) && 'sr-only'">{{
              t(PUBLISH_PLATFORM_LABEL_KEYS[record.platformId])
            }}</span>
            <span
              v-if="recordChipDetail(record)"
              class="tabular-nums"
              :class="recordChipDetail(record)!.toneClass"
            >
              {{ recordChipDetail(record)!.text }}
            </span>
          </button>
        </div>
      </article>

      <div v-if="showDividerBelow(index)" aria-hidden="true" class="mx-3.5 border-b border-stroke-divider" />
    </template>
  </div>
</template>
