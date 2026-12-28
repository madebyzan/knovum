<script setup lang="ts">
import {
  CalendarClock,
  Check,
  Copy,
  ExternalLink,
  Eye,
  MoreHorizontal,
  RefreshCw,
  Trash2,
} from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { writeDesktopClipboardText } from "../../../../foundation/desktop/clipboard";
import { openExternalUrl } from "../../../../foundation/desktop/opener";
import type { PublishJobUpdate } from "../../../../shared/contracts/generated/spaces/PublishJobUpdate";
import type { PublishRecord } from "../../../../shared/contracts/generated/spaces/PublishRecord";
import UiDropdownMenu from "../../../../shared/ui/UiDropdownMenu.vue";
import UiDropdownMenuItem from "../../../../shared/ui/UiDropdownMenuItem.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiSeparator from "../../../../shared/ui/UiSeparator.vue";
import { PUBLISH_PLATFORM_LABEL_KEYS } from "../publish-labels";
import { formatCompactMetric, formatShortDateTime } from "../publish-metrics-format";
import SpacePublishPlatformMark from "./SpacePublishPlatformMark.vue";

const props = defineProps<{
  record: PublishRecord;
  liveUpdate?: PublishJobUpdate | undefined;
  selected?: boolean;
  muted?: boolean;
  showTitle?: boolean;
  syncing?: boolean;
}>();

const emit = defineEmits<{
  select: [record: PublishRecord];
  quickMarkPublished: [record: PublishRecord];
  syncOne: [record: PublishRecord];
  remove: [record: PublishRecord];
}>();

const { t, locale } = useI18n();

const shortStatus = computed(() => {
  switch (props.record.status) {
    case "published":
      return {
        dot: "bg-fg-success",
        text: "text-fg-success",
        label: t("spaces.publishing.statuses.published"),
      };
    case "scheduled":
      return {
        dot: "bg-fg-accent",
        text: "text-fg-accent",
        label: t("spaces.publishing.statuses.scheduled"),
      };
    case "failed":
      return {
        dot: "bg-fg-danger",
        text: "text-fg-danger",
        label: t("spaces.publishing.statuses.failed"),
      };
    case "ready_to_publish":
    case "partial_filled":
      return {
        dot: "bg-fg-warning",
        text: "text-fg-warning",
        label: t("spaces.publishing.center.shortStatuses.pending"),
      };
    case "cancelled":
      return {
        dot: "bg-fg-tertiary",
        text: "text-fg-tertiary",
        label: t("spaces.publishing.statuses.cancelled"),
      };
    default:
      return {
        dot: "bg-fg-accent",
        text: "text-fg-secondary",
        label: t("spaces.publishing.center.shortStatuses.running"),
      };
  }
});

const viewsText = computed(() => {
  const views = props.record.latestMetrics?.views;
  return views !== null && views !== undefined ? formatCompactMetric(views, locale.value) : null;
});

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
    role="button"
    tabindex="0"
    class="group relative flex items-center gap-2.5 px-3 py-2 text-left transition-colors duration-100 outline-none focus-visible:ring-1 focus-visible:ring-stroke-focus focus-visible:ring-inset"
    :class="[selected ? 'bg-surface-control/75' : 'hover:bg-surface-control/40', muted && 'opacity-70']"
    @click="emit('select', record)"
    @keydown.enter.prevent="emit('select', record)"
  >
    <SpacePublishPlatformMark :platform-id="record.platformId" class="size-4 shrink-0" />

    <div class="min-w-0 flex-1">
      <div v-if="showTitle" class="truncate text-caption font-medium text-fg-primary">
        {{ record.payload.title || record.payload.plainText.slice(0, 60) }}
      </div>
      <div class="flex items-center gap-2">
        <span
          class="truncate"
          :class="
            showTitle
              ? 'text-caption-sm text-fg-tertiary'
              : 'w-22 shrink-0 text-caption font-medium text-fg-primary'
          "
        >
          {{ t(PUBLISH_PLATFORM_LABEL_KEYS[record.platformId]) }}
        </span>
        <span class="inline-flex shrink-0 items-center gap-1.5 text-caption-sm" :class="shortStatus.text">
          <span class="size-1.5 rounded-full" :class="shortStatus.dot" />
          <span>{{ shortStatus.label }}</span>
        </span>
        <span v-if="liveUpdate?.stepMessage" class="min-w-0 truncate text-caption-sm text-fg-tertiary">
          {{ liveUpdate.stepMessage }}
        </span>
      </div>
    </div>

    <div class="relative flex shrink-0 items-center justify-end">
      <div
        class="flex items-center gap-2 text-caption-sm text-fg-tertiary tabular-nums transition-opacity duration-100 group-hover:opacity-0"
      >
        <span v-if="viewsText" class="inline-flex items-center gap-1 text-fg-secondary">
          <Eye class="size-3 text-fg-tertiary" />
          <span>{{ viewsText }}</span>
        </span>
        <span v-if="record.scheduledAt" class="inline-flex items-center gap-1 text-fg-accent">
          <CalendarClock class="size-3" />
          <span>{{ formatShortDateTime(record.scheduledAt) }}</span>
        </span>
        <span v-else>{{ formatShortDateTime(record.publishedAt ?? record.updatedAt) }}</span>
      </div>

      <div
        class="pointer-events-none absolute right-0 flex items-center gap-0.5 opacity-0 transition-opacity duration-100 group-hover:pointer-events-auto group-hover:opacity-100"
        @click.stop
      >
        <UiIconButton
          v-if="record.externalUrl"
          size="sm"
          :label="t('spaces.publishing.history.openPost')"
          tooltip
          @click="openPost"
        >
          <ExternalLink class="size-3.5" />
        </UiIconButton>
        <UiIconButton
          v-else-if="record.status !== 'published' && record.status !== 'cancelled'"
          size="sm"
          :label="t('spaces.publishing.history.markPublished')"
          tooltip
          @click="emit('quickMarkPublished', record)"
        >
          <Check class="size-3.5 text-fg-success" />
        </UiIconButton>

        <UiDropdownMenu align="end" :side-offset="4" class="w-44">
          <template #trigger>
            <UiIconButton size="sm" :label="t('common.more')">
              <MoreHorizontal class="size-3.5" />
            </UiIconButton>
          </template>
          <UiDropdownMenuItem :disabled="syncing ?? false" @select="emit('syncOne', record)">
            <RefreshCw class="size-3.5 text-fg-secondary" />
            <span>{{ t("spaces.publishing.center.actions.syncRecord") }}</span>
          </UiDropdownMenuItem>
          <UiDropdownMenuItem v-if="record.externalUrl" @select="void copyLink()">
            <Copy class="size-3.5 text-fg-secondary" />
            <span>{{ t("spaces.publishing.center.actions.copyLink") }}</span>
          </UiDropdownMenuItem>
          <UiSeparator class="my-1" />
          <UiDropdownMenuItem destructive @select="emit('remove', record)">
            <Trash2 class="size-3.5" />
            <span>{{ t("common.delete") }}</span>
          </UiDropdownMenuItem>
        </UiDropdownMenu>
      </div>
    </div>
  </div>
</template>
