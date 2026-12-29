<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { PublishRecord } from "../../../../shared/contracts/generated/spaces/PublishRecord";
import { formatCompactMetric, formatMetricDelta } from "../publish-metrics-format";

const props = defineProps<{
  record: PublishRecord;
}>();

const { t, locale } = useI18n();

const preferSharesInFourthSlot = computed(() => {
  const m = props.record.latestMetrics;
  if (props.record.platformId === "x" || props.record.platformId === "linkedin") return true;
  return (m?.shares ?? null) !== null && (m?.favorites ?? null) === null;
});

const extraSharesCount = computed(() => {
  const m = props.record.latestMetrics;
  return !preferSharesInFourthSlot.value && m?.shares ? m.shares : null;
});

const statCells = computed(() => {
  const m = props.record.latestMetrics;
  const loc = locale.value;
  const fourth = preferSharesInFourthSlot.value
    ? {
        key: "shares",
        label: t("spaces.publishing.center.metrics.shares"),
        value: formatCompactMetric(m?.shares, loc),
        delta: null,
      }
    : {
        key: "favorites",
        label: t("spaces.publishing.center.metrics.favorites"),
        value: formatCompactMetric(m?.favorites, loc),
        delta: null,
      };
  return [
    {
      key: "views",
      label: t("spaces.publishing.center.metrics.views"),
      value: formatCompactMetric(m?.views, loc),
      delta: formatMetricDelta(m?.viewsDelta, loc),
    },
    {
      key: "likes",
      label: t("spaces.publishing.center.metrics.likes"),
      value: formatCompactMetric(m?.likes, loc),
      delta: formatMetricDelta(m?.likesDelta, loc),
    },
    {
      key: "comments",
      label: t("spaces.publishing.center.metrics.comments"),
      value: formatCompactMetric(m?.comments, loc),
      delta: null,
    },
    fourth,
  ];
});
</script>

<template>
  <div class="border-b border-stroke-divider bg-surface-canvas/55">
    <div class="grid grid-cols-4 divide-x divide-stroke-divider">
      <div v-for="cell in statCells" :key="cell.key" class="flex min-w-0 flex-col gap-0.5 px-4 py-3">
        <span class="truncate text-caption-sm text-fg-tertiary">{{ cell.label }}</span>
        <span class="truncate text-title-sm font-semibold text-fg-primary tabular-nums">
          {{ cell.value }}
        </span>
        <span v-if="cell.delta" class="truncate text-[10px] font-medium text-fg-success tabular-nums">
          {{ cell.delta }}
        </span>
      </div>
    </div>

    <div
      v-if="extraSharesCount !== null"
      class="flex items-center justify-between border-t border-stroke-divider px-4 py-1.5 text-caption-sm"
    >
      <span class="text-fg-tertiary">{{ t("spaces.publishing.center.metrics.shares") }}</span>
      <span class="font-medium text-fg-primary tabular-nums">
        {{ formatCompactMetric(extraSharesCount, locale) }}
      </span>
    </div>
  </div>
</template>
