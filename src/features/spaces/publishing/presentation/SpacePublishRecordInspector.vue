<script setup lang="ts">
import { ArrowLeft, ArrowUpRight, Copy, ExternalLink, FileText, RefreshCw, Trash2, X } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { writeDesktopClipboardText } from "../../../../foundation/desktop/clipboard";
import { openExternalUrl } from "../../../../foundation/desktop/opener";
import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { PublishDispatchStatus } from "../../../../shared/contracts/generated/spaces/PublishDispatchStatus";
import type { PublishRecord } from "../../../../shared/contracts/generated/spaces/PublishRecord";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiInput from "../../../../shared/ui/UiInput.vue";
import UiSegmentedControl from "../../../../shared/ui/UiSegmentedControl.vue";
import { describePublishError } from "../publish-diagnostics";
import { PUBLISH_PLATFORM_LABEL_KEYS, resolvePublishStatusDisplay } from "../publish-labels";
import { formatCompactMetric, formatMetricDelta, formatShortDateTime } from "../publish-metrics-format";
import SpacePublishDiagnosticsSection from "./SpacePublishDiagnosticsSection.vue";
import SpacePublishPlatformMark from "./SpacePublishPlatformMark.vue";

const props = defineProps<{
  record: PublishRecord;
  syncing?: boolean;
}>();

const emit = defineEmits<{
  close: [];
  confirmStatus: [record: PublishRecord, status: PublishDispatchStatus, externalUrl: string];
  syncOne: [record: PublishRecord];
  remove: [record: PublishRecord];
  revealNode: [spaceId: string, nodeId: string];
  repurpose: [spaceId: string, nodeIds: string[]];
}>();

const { t, locale } = useI18n();
const statusDraft = ref<PublishDispatchStatus>("published");
const urlDraft = ref("");

watch(
  () => props.record,
  (rec) => {
    statusDraft.value = rec.status === "scheduled" || rec.status === "published" ? rec.status : "published";
    urlDraft.value = rec.externalUrl ?? "";
  },
  { immediate: true },
);

const statusOptions = computed<Array<{ value: PublishDispatchStatus; label: string }>>(() => [
  { value: "published", label: t("spaces.publishing.statuses.published") },
  { value: "scheduled", label: t("spaces.publishing.statuses.scheduled") },
  { value: "ready_to_publish", label: t("spaces.publishing.center.shortStatuses.pending") },
]);

const statusMeta = computed(() => resolvePublishStatusDisplay(props.record.status));
const humanError = computed(() => describePublishError(props.record.errorMessage, t));
const bodyExcerpt = computed(() => {
  const title = props.record.payload.title.trim();
  const body = props.record.payload.plainText.trim();
  if (!body || body === title) return "";
  return body.slice(0, 180);
});
const isDirty = computed(
  () =>
    statusDraft.value !== props.record.status || urlDraft.value.trim() !== (props.record.externalUrl ?? ""),
);

const metricRows = computed(() => {
  const m = props.record.latestMetrics;
  if (!m) return [];
  const entries: Array<[string, number | null | undefined, string | null | undefined]> = [
    [t("spaces.publishing.center.metrics.views"), m.views, formatMetricDelta(m.viewsDelta, locale.value)],
    [t("spaces.publishing.center.metrics.likes"), m.likes, null],
    [t("spaces.publishing.center.metrics.comments"), m.comments, null],
    [t("spaces.publishing.center.metrics.favorites"), m.favorites, null],
    [t("spaces.publishing.center.metrics.shares"), m.shares, null],
  ];
  return entries
    .filter(([, val]) => val !== null && val !== undefined)
    .map(([label, val, delta]) => ({
      label,
      value: formatCompactMetric(val!, locale.value),
      delta,
    }));
});

function saveStatus() {
  emit("confirmStatus", props.record, statusDraft.value, urlDraft.value.trim());
}

async function openPostUrl() {
  const url = urlDraft.value.trim();
  if (!url) return;
  try {
    await openExternalUrl(url);
  } catch (caught) {
    toast.error(getErrorMessage(caught));
  }
}

async function copyUrl() {
  const url = props.record.externalUrl || urlDraft.value.trim();
  if (!url) return;
  await writeDesktopClipboardText(url);
  toast.success(t("spaces.publishing.center.linkCopied"));
}
</script>

<template>
  <aside data-testid="publish-record-inspector" class="flex h-full min-h-0 flex-col bg-surface-canvas">
    <header class="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-stroke-divider px-3">
      <div class="flex min-w-0 items-center gap-2">
        <UiIconButton size="sm" class="@min-[720px]:hidden" :label="t('common.back')" @click="emit('close')">
          <ArrowLeft class="size-3.5" :stroke-width="1.6" />
        </UiIconButton>
        <SpacePublishPlatformMark :platform-id="record.platformId" class="size-4 shrink-0" />
        <span class="truncate text-label font-medium text-fg-primary">
          {{ t(PUBLISH_PLATFORM_LABEL_KEYS[record.platformId]) }}
        </span>
        <span
          class="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-px text-caption-sm font-medium"
          :class="statusMeta.badgeClass"
        >
          <span class="size-1.5 rounded-full" :class="statusMeta.dotClass" />
          <span>{{ t(statusMeta.labelKey) }}</span>
        </span>
      </div>
      <div class="flex shrink-0 items-center gap-1.5">
        <span class="text-caption-sm text-fg-tertiary tabular-nums">
          {{ formatShortDateTime(record.scheduledAt ?? record.publishedAt ?? record.updatedAt) }}
        </span>
        <UiIconButton
          size="sm"
          class="hidden @min-[720px]:inline-flex"
          :label="t('common.close')"
          @click="emit('close')"
        >
          <X class="size-3.5" :stroke-width="1.6" />
        </UiIconButton>
      </div>
    </header>

    <div class="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3.5">
      <div>
        <p class="text-body font-medium text-fg-primary">
          {{ record.payload.title || record.payload.plainText.slice(0, 80) }}
        </p>
        <p v-if="bodyExcerpt" class="mt-1 line-clamp-2 text-caption leading-relaxed text-fg-secondary">
          {{ bodyExcerpt }}
        </p>
        <div v-if="record.sources.length > 0" class="mt-2 flex flex-wrap items-center gap-2">
          <button
            v-for="src in record.sources"
            :key="src.nodeId"
            type="button"
            class="inline-flex max-w-full items-center gap-1 rounded-md bg-surface-control/70 px-2 py-1 text-caption-sm text-fg-secondary transition-colors hover:bg-surface-control-hover hover:text-fg-primary"
            @click="emit('revealNode', record.spaceId, src.nodeId)"
          >
            <FileText class="size-3 shrink-0 text-fg-tertiary" />
            <span class="truncate">{{ src.sourceTitle || src.nodeId }}</span>
          </button>
          <UiButton
            size="sm"
            variant="ghost"
            @click="
              emit(
                'repurpose',
                record.spaceId,
                record.sources.map((s) => s.nodeId),
              )
            "
          >
            <span>{{ t("spaces.publishing.center.actions.publishMore") }}</span>
            <ArrowUpRight class="size-3" />
          </UiButton>
        </div>
      </div>

      <div
        v-if="humanError"
        class="rounded-lg border border-stroke-danger/30 bg-surface-danger-subtle px-3 py-2 text-caption text-fg-danger"
      >
        {{ humanError }}
      </div>

      <form class="space-y-2.5 border-t border-stroke-divider pt-3.5" @submit.prevent="saveStatus">
        <div class="flex items-center justify-between gap-2">
          <span class="text-caption-sm font-medium text-fg-secondary">
            {{ t("spaces.publishing.center.confirmDialog.statusLabel") }}
          </span>
          <UiSegmentedControl
            v-model="statusDraft"
            size="sm"
            :options="statusOptions"
            :aria-label="t('spaces.publishing.center.confirmDialog.statusLabel')"
          />
        </div>

        <div class="flex items-center gap-1.5">
          <UiInput
            v-model="urlDraft"
            size="sm"
            type="url"
            class="min-w-0 flex-1"
            :placeholder="t('spaces.publishing.history.urlPlaceholder')"
          />
          <UiIconButton
            v-if="urlDraft.trim()"
            size="sm"
            :label="t('spaces.publishing.history.openPost')"
            tooltip
            @click="void openPostUrl()"
          >
            <ExternalLink class="size-3.5" />
          </UiIconButton>
          <UiIconButton
            v-if="urlDraft.trim()"
            size="sm"
            :label="t('spaces.publishing.center.actions.copyLink')"
            tooltip
            @click="void copyUrl()"
          >
            <Copy class="size-3.5" />
          </UiIconButton>
        </div>

        <UiButton
          type="submit"
          size="sm"
          :variant="isDirty ? 'primary' : 'secondary'"
          :disabled="!isDirty"
          class="w-full"
        >
          {{ t("common.save") }}
        </UiButton>
      </form>

      <div v-if="metricRows.length > 0" class="border-t border-stroke-divider pt-3.5">
        <div class="grid grid-cols-2 gap-2">
          <div
            v-for="row in metricRows"
            :key="row.label"
            class="flex flex-col gap-0.5 rounded-lg bg-surface-muted/70 px-3 py-2"
          >
            <span class="text-caption-sm text-fg-tertiary">{{ row.label }}</span>
            <span class="text-label font-semibold text-fg-primary tabular-nums">
              {{ row.value }}
              <span v-if="row.delta" class="ml-1 text-caption-sm font-medium text-fg-success">
                {{ row.delta }}
              </span>
            </span>
          </div>
        </div>
      </div>

      <SpacePublishDiagnosticsSection :record="record" />
    </div>

    <footer class="flex shrink-0 items-center justify-between border-t border-stroke-divider px-3 py-2">
      <UiButton size="sm" variant="ghost" :loading="syncing ?? false" @click="emit('syncOne', record)">
        <RefreshCw v-if="!syncing" class="size-3.5" />
        <span>{{ t("spaces.publishing.center.actions.syncRecord") }}</span>
      </UiButton>
      <UiButton size="sm" variant="ghost" class="text-fg-danger" @click="emit('remove', record)">
        <Trash2 class="size-3.5" />
        <span>{{ t("common.delete") }}</span>
      </UiButton>
    </footer>
  </aside>
</template>
