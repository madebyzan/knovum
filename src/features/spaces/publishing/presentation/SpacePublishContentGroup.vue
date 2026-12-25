<script setup lang="ts">
import { ArrowUpRight, FileText, RefreshCw } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import type { PublishJobUpdate } from "../../../../shared/contracts/generated/spaces/PublishJobUpdate";
import type { PublishRecord } from "../../../../shared/contracts/generated/spaces/PublishRecord";
import UiButton from "../../../../shared/ui/UiButton.vue";
import type { PublishContentGroup } from "../publish-grouping";
import { formatCompactMetric, formatMetricDelta } from "../publish-metrics-format";
import SpacePublishPlatformStatus from "./SpacePublishPlatformStatus.vue";

defineProps<{
  group: PublishContentGroup;
  liveUpdates: Record<string, PublishJobUpdate>;
  showSpaceTitle?: boolean;
  syncing?: boolean;
}>();

const emit = defineEmits<{
  revealNode: [spaceId: string, nodeId: string];
  repurpose: [spaceId: string, nodeIds: string[]];
  openMarkDialog: [record: PublishRecord];
  openDiagnostics: [record: PublishRecord];
  syncOne: [record: PublishRecord];
  remove: [record: PublishRecord];
}>();

const { t, locale } = useI18n();
</script>

<template>
  <article
    data-testid="publish-content-group"
    class="overflow-hidden rounded-panel border border-stroke-default bg-surface-raised"
  >
    <header class="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center gap-2">
          <button
            v-if="group.primaryNodeId"
            type="button"
            class="group/title inline-flex min-w-0 items-center gap-1.5 text-left text-body-lg font-semibold text-fg-primary transition-colors hover:text-fg-accent"
            @click="emit('revealNode', group.spaceId, group.primaryNodeId)"
          >
            <FileText class="size-3.5 shrink-0 text-fg-tertiary group-hover/title:text-fg-accent" />
            <span class="truncate">{{ group.title }}</span>
          </button>
          <h3 v-else class="truncate text-body-lg font-semibold text-fg-primary">
            {{ group.title }}
          </h3>

          <span
            v-if="showSpaceTitle && group.spaceTitle"
            class="shrink-0 rounded-md bg-surface-muted px-1.5 py-0.5 text-caption-sm text-fg-secondary"
          >
            {{ group.spaceTitle }}
          </span>

          <span
            v-if="group.hasSourceDrift"
            data-testid="publish-source-drift-badge"
            class="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface-warning-subtle px-2 py-0.5 text-caption-sm font-medium text-fg-warning"
            :title="t('spaces.publishing.center.sourceDriftHint')"
          >
            <RefreshCw class="size-2.5" />
            <span>{{ t("spaces.publishing.center.sourceDrift") }}</span>
          </span>
        </div>

        <div class="mt-1 flex flex-wrap items-center gap-2 text-caption-sm text-fg-tertiary tabular-nums">
          <span>
            {{ t("spaces.publishing.center.groupPlatformCount", { count: group.records.length }) }}
          </span>
          <template v-if="group.totalViews > 0">
            <span>·</span>
            <span>
              {{
                t("spaces.publishing.center.groupViews", {
                  count: formatCompactMetric(group.totalViews, locale),
                })
              }}
            </span>
            <span v-if="formatMetricDelta(group.viewsDelta, locale)" class="text-fg-success">
              {{ formatMetricDelta(group.viewsDelta, locale) }}
            </span>
          </template>
          <template v-if="group.totalEngagement > 0">
            <span>·</span>
            <span>
              {{
                t("spaces.publishing.center.groupEngagement", {
                  count: formatCompactMetric(group.totalEngagement, locale),
                })
              }}
            </span>
          </template>
        </div>
      </div>

      <div class="flex shrink-0 items-center gap-1.5">
        <UiButton
          v-if="group.sources.length > 0"
          size="sm"
          variant="secondary"
          @click="
            emit(
              'repurpose',
              group.spaceId,
              group.sources.map((s) => s.nodeId),
            )
          "
        >
          <span>{{ t("spaces.publishing.center.actions.publishMore") }}</span>
          <ArrowUpRight class="size-3.5" />
        </UiButton>
      </div>
    </header>

    <div class="divide-y divide-stroke-divider border-t border-stroke-divider bg-surface-muted/40">
      <SpacePublishPlatformStatus
        v-for="record in group.records"
        :key="record.id"
        :record="record"
        :live-update="liveUpdates[record.id]"
        :syncing="syncing ?? false"
        @open-mark-dialog="emit('openMarkDialog', $event)"
        @open-diagnostics="emit('openDiagnostics', $event)"
        @sync-one="emit('syncOne', $event)"
        @remove="emit('remove', $event)"
        @reveal-node="(spaceId, nodeId) => emit('revealNode', spaceId, nodeId)"
      />
    </div>
  </article>
</template>
