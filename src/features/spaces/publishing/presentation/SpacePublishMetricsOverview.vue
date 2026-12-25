<script setup lang="ts">
import { useI18n } from "vue-i18n";

import type { PublishKpiSummary } from "../publish-grouping";
import { formatCompactMetric, formatMetricDelta, formatShortDateTime } from "../publish-metrics-format";

defineProps<{
  kpi: PublishKpiSummary;
}>();

const { t, locale } = useI18n();
</script>

<template>
  <section
    data-testid="publish-metrics-overview"
    class="grid grid-cols-2 divide-x divide-stroke-divider rounded-panel border border-stroke-default bg-surface-raised sm:grid-cols-4"
  >
    <div class="px-4 py-3.5">
      <p class="text-caption-sm font-medium text-fg-tertiary">
        {{ t("spaces.publishing.center.kpi.published") }}
      </p>
      <div class="mt-1 flex items-baseline gap-2">
        <span class="text-title font-semibold text-fg-primary tabular-nums">
          {{ kpi.publishedCount }}
        </span>
        <span v-if="kpi.pendingCount > 0" class="text-caption-sm text-fg-tertiary tabular-nums">
          {{ t("spaces.publishing.center.kpi.pendingInline", { count: kpi.pendingCount }) }}
        </span>
      </div>
    </div>

    <div class="px-4 py-3.5">
      <p class="text-caption-sm font-medium text-fg-tertiary">
        {{ t("spaces.publishing.center.kpi.scheduled") }}
      </p>
      <div class="mt-1 flex items-baseline gap-2">
        <span class="text-title font-semibold text-fg-primary tabular-nums">
          {{ kpi.scheduledCount }}
        </span>
        <span v-if="kpi.nextScheduledAt" class="truncate text-caption-sm text-fg-tertiary tabular-nums">
          {{ formatShortDateTime(kpi.nextScheduledAt) }}
        </span>
      </div>
    </div>

    <div class="border-t border-stroke-divider px-4 py-3.5 sm:border-t-0">
      <p class="text-caption-sm font-medium text-fg-tertiary">
        {{ t("spaces.publishing.center.kpi.views") }}
      </p>
      <div class="mt-1 flex items-baseline gap-2">
        <span class="text-title font-semibold text-fg-primary tabular-nums">
          {{ formatCompactMetric(kpi.totalViews, locale) }}
        </span>
        <span
          v-if="formatMetricDelta(kpi.viewsDelta, locale)"
          class="rounded-full bg-surface-success-subtle px-1.5 py-px text-caption-sm font-medium text-fg-success tabular-nums"
        >
          {{ formatMetricDelta(kpi.viewsDelta, locale) }}
        </span>
      </div>
    </div>

    <div class="border-t border-stroke-divider px-4 py-3.5 sm:border-t-0">
      <p class="text-caption-sm font-medium text-fg-tertiary">
        {{ t("spaces.publishing.center.kpi.engagement") }}
      </p>
      <div class="mt-1 flex items-baseline gap-2">
        <span class="text-title font-semibold text-fg-primary tabular-nums">
          {{ formatCompactMetric(kpi.totalEngagement, locale) }}
        </span>
        <span v-if="kpi.totalEngagement > 0" class="truncate text-caption-sm text-fg-tertiary tabular-nums">
          {{
            t("spaces.publishing.center.kpi.engagementBreakdown", {
              likes: formatCompactMetric(kpi.totalLikes, locale),
              comments: formatCompactMetric(kpi.totalComments, locale),
              favorites: formatCompactMetric(kpi.totalFavorites, locale),
            })
          }}
        </span>
      </div>
    </div>
  </section>
</template>
