<script setup lang="ts">
import { ArrowUpRight, ChevronRight, FileText, RefreshCw } from "@lucide/vue";
import { shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import type { PublishJobUpdate } from "../../../../shared/contracts/generated/spaces/PublishJobUpdate";
import type { PublishRecord } from "../../../../shared/contracts/generated/spaces/PublishRecord";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import type { PublishContentGroup } from "../publish-grouping";
import SpacePublishPlatformStatus from "./SpacePublishPlatformStatus.vue";

defineProps<{
  group: PublishContentGroup;
  liveUpdates: Record<string, PublishJobUpdate>;
  selectedRecordId?: string | null;
  showSpaceTitle?: boolean;
  syncing?: boolean;
}>();

const emit = defineEmits<{
  select: [record: PublishRecord];
  revealNode: [spaceId: string, nodeId: string];
  repurpose: [spaceId: string, nodeIds: string[]];
  quickMarkPublished: [record: PublishRecord];
  syncOne: [record: PublishRecord];
  remove: [record: PublishRecord];
}>();

const { t } = useI18n();
const historyExpanded = shallowRef(false);
</script>

<template>
  <article
    data-testid="publish-content-group"
    class="overflow-hidden rounded-panel border border-stroke-divider bg-surface-raised"
  >
    <header
      class="flex items-center justify-between gap-2 border-b border-stroke-divider bg-surface-muted/40 px-3 py-2"
    >
      <div class="flex min-w-0 flex-1 items-center gap-1.5">
        <button
          v-if="group.primaryNodeId"
          type="button"
          class="group/title inline-flex min-w-0 items-center gap-1.5 text-left text-caption font-semibold text-fg-primary transition-colors hover:text-fg-accent"
          @click="emit('revealNode', group.spaceId, group.primaryNodeId)"
        >
          <FileText class="size-3.5 shrink-0 text-fg-tertiary group-hover/title:text-fg-accent" />
          <span class="truncate">{{ group.title }}</span>
        </button>
        <h3 v-else class="truncate text-caption font-semibold text-fg-primary">
          {{ group.title }}
        </h3>

        <span
          v-if="showSpaceTitle && group.spaceTitle"
          class="shrink-0 rounded bg-surface-control/70 px-1.5 py-px text-caption-sm text-fg-tertiary"
        >
          {{ group.spaceTitle }}
        </span>

        <span
          v-if="group.hasSourceDrift"
          data-testid="publish-source-drift-badge"
          class="inline-flex shrink-0 items-center text-fg-warning"
          :title="t('spaces.publishing.center.sourceDriftHint')"
        >
          <RefreshCw class="size-3" />
        </span>
      </div>

      <div class="flex shrink-0 items-center gap-1">
        <span class="text-caption-sm text-fg-tertiary tabular-nums">
          {{ t("spaces.publishing.center.groupPlatformCount", { count: group.platformCount }) }}
        </span>
        <UiIconButton
          v-if="group.sources.length > 0"
          size="sm"
          :label="t('spaces.publishing.center.actions.publishMore')"
          tooltip
          @click="
            emit(
              'repurpose',
              group.spaceId,
              group.sources.map((s) => s.nodeId),
            )
          "
        >
          <ArrowUpRight class="size-3.5" />
        </UiIconButton>
      </div>
    </header>

    <div class="divide-y divide-stroke-divider/70">
      <SpacePublishPlatformStatus
        v-for="record in group.latestRecords"
        :key="record.id"
        :record="record"
        :live-update="liveUpdates[record.id]"
        :selected="selectedRecordId === record.id"
        :syncing="syncing ?? false"
        @select="emit('select', $event)"
        @quick-mark-published="emit('quickMarkPublished', $event)"
        @sync-one="emit('syncOne', $event)"
        @remove="emit('remove', $event)"
      />
    </div>

    <div v-if="group.earlierRecords.length > 0" class="border-t border-stroke-divider/70">
      <button
        type="button"
        class="flex w-full items-center gap-1.5 px-3 py-1.5 text-left text-caption-sm text-fg-tertiary transition-colors hover:bg-surface-control/30 hover:text-fg-secondary"
        :aria-expanded="historyExpanded"
        @click="historyExpanded = !historyExpanded"
      >
        <ChevronRight
          class="size-3 transition-transform duration-150"
          :class="historyExpanded && 'rotate-90'"
        />
        <span>
          {{ t("spaces.publishing.center.earlierAttempts", { count: group.earlierRecords.length }) }}
        </span>
      </button>

      <div v-if="historyExpanded" class="divide-y divide-stroke-divider/60 border-t border-stroke-divider/60">
        <SpacePublishPlatformStatus
          v-for="record in group.earlierRecords"
          :key="record.id"
          :record="record"
          :live-update="liveUpdates[record.id]"
          :selected="selectedRecordId === record.id"
          muted
          :syncing="syncing ?? false"
          @select="emit('select', $event)"
          @quick-mark-published="emit('quickMarkPublished', $event)"
          @sync-one="emit('syncOne', $event)"
          @remove="emit('remove', $event)"
        />
      </div>
    </div>
  </article>
</template>
