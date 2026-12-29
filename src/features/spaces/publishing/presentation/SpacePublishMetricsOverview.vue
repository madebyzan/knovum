<script setup lang="ts">
import { computed, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import type { PublishMetricsDailyPoint } from "../../../../shared/contracts/generated/spaces/PublishMetricsDailyPoint";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import { buildOverviewDailySeries, computeEngagementRate, formatPercent } from "../publish-analytics";
import type { PublishKpiSummary } from "../publish-grouping";
import { PUBLISH_PLATFORM_LABEL_KEYS } from "../publish-labels";
import { formatCompactMetric } from "../publish-metrics-format";
import { buildPlatformTrafficTrendConfig, resolvePlatformBrandColor } from "./publish-chart-options";
import SpacePublishChart from "./SpacePublishChart.vue";

const props = defineProps<{
  platformFilter: SocialPlatformId | "all";
  seriesPoints: readonly PublishMetricsDailyPoint[];
  kpi: PublishKpiSummary;
  connectionLabel: string;
  connectionDotClass: string;
}>();

const { t, locale } = useI18n();
const chartMetric = shallowRef<"views" | "engagement">("views");
const dayWindow = shallowRef<7 | 14 | 30>(14);
const themeRev = shallowRef(0);

const filteredSeriesPoints = computed(() =>
  props.platformFilter === "all"
    ? props.seriesPoints
    : props.seriesPoints.filter((pt) => pt.platformId === props.platformFilter),
);

const dailySeries = computed(() =>
  buildOverviewDailySeries(filteredSeriesPoints.value, chartMetric.value, dayWindow.value),
);

const engagementRate = computed(() => computeEngagementRate(props.kpi.totalViews, props.kpi.totalEngagement));
const platformLabel = (id: SocialPlatformId) => t(PUBLISH_PLATFORM_LABEL_KEYS[id]);

const trendChartConfig = computed(() => {
  void themeRev.value;
  return buildPlatformTrafficTrendConfig(dailySeries.value, platformLabel, locale.value);
});
</script>

<template>
  <section
    data-testid="publish-metrics-overview"
    :aria-label="t('spaces.publishing.center.overview.trafficTrend')"
    class="shrink-0 border-b border-stroke-divider bg-surface-canvas px-5 pt-5 pb-4"
  >
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div class="flex flex-wrap items-baseline gap-x-6 gap-y-2 tabular-nums">
        <div class="flex flex-col">
          <div class="flex items-baseline gap-1.5">
            <span class="text-display font-semibold tracking-title text-fg-primary">
              {{ kpi.hasAnyMetrics ? formatCompactMetric(kpi.totalViews, locale) : "—" }}
            </span>
            <span v-if="kpi.viewsDelta > 0" class="text-caption-sm font-medium text-fg-success">
              +{{ formatCompactMetric(kpi.viewsDelta, locale) }}
            </span>
          </div>
          <span class="text-caption-sm text-fg-tertiary">
            {{ t("spaces.publishing.center.overview.totalViews") }}
          </span>
        </div>

        <span aria-hidden="true" class="h-7 w-px self-center bg-stroke-divider" />

        <div class="flex flex-col">
          <span class="text-title font-semibold tracking-title text-fg-primary">
            {{ kpi.hasAnyMetrics ? formatCompactMetric(kpi.totalEngagement, locale) : "—" }}
          </span>
          <span class="text-caption-sm text-fg-tertiary">
            {{ t("spaces.publishing.center.overview.totalEngagement") }}
          </span>
        </div>

        <span aria-hidden="true" class="h-7 w-px self-center bg-stroke-divider" />

        <div class="flex flex-col">
          <span class="text-title font-semibold tracking-title text-fg-primary">
            {{ formatPercent(engagementRate) }}
          </span>
          <span class="text-caption-sm text-fg-tertiary">
            {{ t("spaces.publishing.center.overview.engagementRate") }}
          </span>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-3 pt-0.5 select-none">
        <span class="inline-flex items-center gap-1.5 text-caption-sm text-fg-tertiary">
          <span class="size-1.5 rounded-full" :class="connectionDotClass" />
          <span>{{ connectionLabel }}</span>
        </span>

        <div class="inline-flex items-center rounded-md bg-surface-muted p-0.5">
          <button
            type="button"
            class="h-5 rounded-sm px-2 text-caption-sm font-medium transition-colors duration-100"
            :class="
              chartMetric === 'views'
                ? 'bg-surface-raised text-fg-primary shadow-control'
                : 'text-fg-tertiary hover:text-fg-primary'
            "
            @click="chartMetric = 'views'"
          >
            {{ t("spaces.publishing.center.metrics.views") }}
          </button>
          <button
            type="button"
            class="h-5 rounded-sm px-2 text-caption-sm font-medium transition-colors duration-100"
            :class="
              chartMetric === 'engagement'
                ? 'bg-surface-raised text-fg-primary shadow-control'
                : 'text-fg-tertiary hover:text-fg-primary'
            "
            @click="chartMetric = 'engagement'"
          >
            {{ t("spaces.publishing.center.columns.engagement") }}
          </button>
        </div>

        <div class="inline-flex items-center rounded-md bg-surface-muted p-0.5">
          <button
            v-for="days in [7, 14, 30] as const"
            :key="days"
            type="button"
            class="h-5 rounded-sm px-1.5 text-caption-sm font-medium tabular-nums transition-colors duration-100"
            :class="
              dayWindow === days
                ? 'bg-surface-raised text-fg-primary shadow-control'
                : 'text-fg-tertiary hover:text-fg-primary'
            "
            @click="dayWindow = days"
          >
            {{ days }}d
          </button>
        </div>
      </div>
    </div>

    <div v-if="dailySeries.platforms.length > 0" class="mt-2.5 flex flex-wrap items-center gap-3">
      <span
        v-for="item in dailySeries.platforms.slice(0, 6)"
        :key="item.platformId"
        class="inline-flex items-center gap-1.5 text-caption-sm text-fg-secondary"
      >
        <span
          class="size-1.5 rounded-full"
          :style="{ backgroundColor: resolvePlatformBrandColor(item.platformId) }"
        />
        <span>{{ t(PUBLISH_PLATFORM_LABEL_KEYS[item.platformId]) }}</span>
      </span>
    </div>

    <div class="mt-2.5 h-[136px] w-full">
      <SpacePublishChart
        v-if="dailySeries.platforms.length > 0"
        :config="trendChartConfig"
        @theme-change="themeRev += 1"
      />
      <div v-else class="grid h-full place-items-center text-center text-caption text-fg-tertiary">
        {{ t("spaces.publishing.center.overview.noMetricsYet") }}
      </div>
    </div>
  </section>
</template>
