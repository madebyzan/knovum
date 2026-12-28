<script setup lang="ts">
import {
  Activity,
  Bookmark,
  CalendarClock,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  Heart,
  Link2,
  MessageCircle,
  MoreHorizontal,
  RefreshCw,
  Share2,
  Trash2,
} from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { writeDesktopClipboardText } from "../../../../foundation/desktop/clipboard";
import { openExternalUrl } from "../../../../foundation/desktop/opener";
import type { PublishJobUpdate } from "../../../../shared/contracts/generated/spaces/PublishJobUpdate";
import type { PublishRecord } from "../../../../shared/contracts/generated/spaces/PublishRecord";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiDropdownMenu from "../../../../shared/ui/UiDropdownMenu.vue";
import UiDropdownMenuItem from "../../../../shared/ui/UiDropdownMenuItem.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiSeparator from "../../../../shared/ui/UiSeparator.vue";
import { PUBLISH_PLATFORM_LABEL_KEYS, PUBLISH_STATUS_LABEL_KEYS } from "../publish-labels";
import { formatCompactMetric, formatMetricDelta, formatShortDateTime } from "../publish-metrics-format";
import SpacePublishPlatformMark from "./SpacePublishPlatformMark.vue";

const props = defineProps<{
  record: PublishRecord;
  liveUpdate?: PublishJobUpdate | undefined;
  showTitle?: boolean;
  syncing?: boolean;
}>();

const emit = defineEmits<{
  openMarkDialog: [record: PublishRecord];
  openDiagnostics: [record: PublishRecord];
  syncOne: [record: PublishRecord];
  remove: [record: PublishRecord];
  revealNode: [spaceId: string, nodeId: string];
}>();

const { t, locale } = useI18n();

const statusDotClass = computed(() => {
  switch (props.record.status) {
    case "published":
      return "bg-fg-success";
    case "scheduled":
      return "bg-fg-accent";
    case "failed":
      return "bg-fg-danger";
    case "ready_to_publish":
    case "partial_filled":
      return "bg-fg-warning";
    default:
      return "bg-fg-tertiary";
  }
});

const statusBadgeClass = computed(() => {
  switch (props.record.status) {
    case "published":
      return "bg-surface-success-subtle text-fg-success";
    case "scheduled":
      return "bg-surface-accent-subtle text-fg-accent";
    case "failed":
      return "bg-surface-danger-subtle text-fg-danger";
    case "ready_to_publish":
    case "partial_filled":
      return "bg-surface-warning-subtle text-fg-warning";
    default:
      return "bg-surface-control text-fg-secondary";
  }
});

const hasMetrics = computed(() => {
  const m = props.record.latestMetrics;
  return Boolean(
    m &&
    (m.views !== null ||
      m.likes !== null ||
      m.comments !== null ||
      m.favorites !== null ||
      m.shares !== null),
  );
});

const viewsDelta = computed(() => formatMetricDelta(props.record.latestMetrics?.viewsDelta, locale.value));

function openPost() {
  if (props.record.externalUrl) void openExternalUrl(props.record.externalUrl);
}

async function copyLink() {
  if (!props.record.externalUrl) return;
  await writeDesktopClipboardText(props.record.externalUrl);
  toast.success(t("spaces.publishing.center.linkCopied"));
}
</script>

<template>
  <div
    data-testid="publish-record-row"
    class="group flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 transition-colors duration-100 hover:bg-surface-control/35"
  >
    <div class="flex min-w-36 items-center gap-2.5">
      <SpacePublishPlatformMark :platform-id="record.platformId" class="size-4.5" />
      <div class="min-w-0">
        <div class="flex items-center gap-1.5">
          <span class="truncate text-label text-fg-primary">
            {{ t(PUBLISH_PLATFORM_LABEL_KEYS[record.platformId]) }}
          </span>
          <span
            class="inline-flex items-center gap-1 rounded-full px-1.5 py-px text-caption-sm font-medium"
            :class="statusBadgeClass"
          >
            <span class="size-1.5 rounded-full" :class="statusDotClass" />
            <span>{{ t(PUBLISH_STATUS_LABEL_KEYS[record.status]) }}</span>
          </span>
        </div>
        <div class="mt-0.5 flex items-center gap-2 text-caption-sm text-fg-tertiary tabular-nums">
          <span v-if="record.scheduledAt" class="inline-flex items-center gap-1 text-fg-accent">
            <CalendarClock class="size-3" />
            {{ formatShortDateTime(record.scheduledAt) }}
          </span>
          <span v-else>{{ formatShortDateTime(record.publishedAt ?? record.updatedAt) }}</span>
        </div>
      </div>
    </div>

    <div class="min-w-0 flex-1">
      <template v-if="showTitle">
        <p class="truncate text-body font-medium text-fg-primary">
          {{ record.payload.title || record.payload.plainText.slice(0, 80) }}
        </p>
        <div v-if="record.sources.length > 0" class="mt-0.5 flex flex-wrap items-center gap-1.5">
          <button
            v-for="src in record.sources"
            :key="src.nodeId"
            type="button"
            class="inline-flex items-center gap-1 rounded bg-surface-control/70 px-1.5 py-px text-caption-sm text-fg-secondary hover:bg-surface-control-hover hover:text-fg-primary"
            @click="emit('revealNode', record.spaceId, src.nodeId)"
          >
            <Link2 class="size-2.5 text-fg-tertiary" />
            <span class="max-w-44 truncate">{{ src.sourceTitle || src.nodeId }}</span>
          </button>
        </div>
      </template>

      <p v-if="liveUpdate?.stepMessage" class="truncate text-caption text-fg-secondary">
        {{ liveUpdate.stepMessage }}
      </p>
      <p v-else-if="record.errorMessage" class="truncate text-caption text-fg-danger">
        {{ record.errorMessage }}
      </p>
    </div>

    <div
      v-if="hasMetrics"
      class="flex shrink-0 items-center gap-3 text-caption-sm text-fg-secondary tabular-nums"
    >
      <span class="inline-flex items-center gap-1" :title="t('spaces.publishing.center.metrics.views')">
        <Eye class="size-3 text-fg-tertiary" />
        <strong class="font-medium text-fg-primary">
          {{ formatCompactMetric(record.latestMetrics?.views, locale) }}
        </strong>
        <span v-if="viewsDelta" class="text-fg-success">{{ viewsDelta }}</span>
      </span>
      <span
        v-if="record.latestMetrics?.likes !== null && record.latestMetrics?.likes !== undefined"
        class="inline-flex items-center gap-1"
        :title="t('spaces.publishing.center.metrics.likes')"
      >
        <Heart class="size-3 text-fg-tertiary" />
        <span>{{ formatCompactMetric(record.latestMetrics.likes, locale) }}</span>
      </span>
      <span
        v-if="record.latestMetrics?.comments !== null && record.latestMetrics?.comments !== undefined"
        class="inline-flex items-center gap-1"
        :title="t('spaces.publishing.center.metrics.comments')"
      >
        <MessageCircle class="size-3 text-fg-tertiary" />
        <span>{{ formatCompactMetric(record.latestMetrics.comments, locale) }}</span>
      </span>
      <span
        v-if="record.latestMetrics?.favorites !== null && record.latestMetrics?.favorites !== undefined"
        class="inline-flex items-center gap-1"
        :title="t('spaces.publishing.center.metrics.favorites')"
      >
        <Bookmark class="size-3 text-fg-tertiary" />
        <span>{{ formatCompactMetric(record.latestMetrics.favorites, locale) }}</span>
      </span>
      <span
        v-if="record.latestMetrics?.shares !== null && record.latestMetrics?.shares !== undefined"
        class="inline-flex items-center gap-1"
        :title="t('spaces.publishing.center.metrics.shares')"
      >
        <Share2 class="size-3 text-fg-tertiary" />
        <span>{{ formatCompactMetric(record.latestMetrics.shares, locale) }}</span>
      </span>
    </div>
    <span v-else class="shrink-0 text-caption-sm text-fg-tertiary">
      {{ t("spaces.publishing.center.metrics.notSynced") }}
    </span>

    <div class="flex shrink-0 items-center gap-1">
      <UiButton v-if="record.externalUrl" size="sm" variant="ghost" @click="openPost">
        <ExternalLink class="size-3.5" />
        <span>{{ t("spaces.publishing.history.openPost") }}</span>
      </UiButton>
      <UiButton
        v-else-if="record.status !== 'published' && record.status !== 'cancelled'"
        size="sm"
        variant="secondary"
        @click="emit('openMarkDialog', record)"
      >
        <CheckCircle2 class="size-3.5 text-fg-success" />
        <span>{{ t("spaces.publishing.history.markPublished") }}</span>
      </UiButton>

      <UiDropdownMenu align="end" :side-offset="6" class="w-48">
        <template #trigger>
          <UiIconButton size="sm" :label="t('common.more')">
            <MoreHorizontal class="size-3.5" />
          </UiIconButton>
        </template>
        <UiDropdownMenuItem :disabled="syncing ?? false" @select="emit('syncOne', record)">
          <RefreshCw class="size-3.5 text-fg-secondary" />
          <span>{{ t("spaces.publishing.center.actions.syncRecord") }}</span>
        </UiDropdownMenuItem>
        <UiDropdownMenuItem @select="emit('openMarkDialog', record)">
          <CheckCircle2 class="size-3.5 text-fg-secondary" />
          <span>{{ t("spaces.publishing.center.actions.editLinkAndStatus") }}</span>
        </UiDropdownMenuItem>
        <UiDropdownMenuItem v-if="record.externalUrl" @select="void copyLink()">
          <Copy class="size-3.5 text-fg-secondary" />
          <span>{{ t("spaces.publishing.center.actions.copyLink") }}</span>
        </UiDropdownMenuItem>
        <UiDropdownMenuItem @select="emit('openDiagnostics', record)">
          <Activity class="size-3.5 text-fg-secondary" />
          <span>{{ t("spaces.publishing.center.actions.viewDiagnostics") }}</span>
        </UiDropdownMenuItem>
        <UiSeparator class="my-1" />
        <UiDropdownMenuItem destructive @select="emit('remove', record)">
          <Trash2 class="size-3.5" />
          <span>{{ t("common.delete") }}</span>
        </UiDropdownMenuItem>
      </UiDropdownMenu>
    </div>
  </div>
</template>
