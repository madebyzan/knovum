<script setup lang="ts">
import { ArrowUpRight, Copy, ExternalLink, FileText, Pencil, RefreshCw, Trash2, X } from "@lucide/vue";
import { withoutProtocol } from "ufo";
import { computed, ref, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { writeDesktopClipboardText } from "../../../../foundation/desktop/clipboard";
import { openExternalUrl } from "../../../../foundation/desktop/opener";
import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { PublishDispatchStatus } from "../../../../shared/contracts/generated/spaces/PublishDispatchStatus";
import type { PublishRecord } from "../../../../shared/contracts/generated/spaces/PublishRecord";
import { toast } from "../../../../shared/ui/toast";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiInput from "../../../../shared/ui/UiInput.vue";
import UiScrollArea from "../../../../shared/ui/UiScrollArea.vue";
import { describePublishError } from "../publish-diagnostics";
import {
  isSelfNamedPlatformMark,
  PUBLISH_PLATFORM_LABEL_KEYS,
  resolvePublishStatusDisplay,
} from "../publish-labels";
import { formatShortDateTime } from "../publish-metrics-format";
import SpacePublishDiagnosticsSection from "./SpacePublishDiagnosticsSection.vue";
import SpacePublishMetricsStrip from "./SpacePublishMetricsStrip.vue";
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

const { t } = useI18n();
const statusDraft = ref<PublishDispatchStatus>("published");
const urlDraft = ref("");
const editingUrl = shallowRef(false);

const normalizeEditableStatus = (status: PublishDispatchStatus): PublishDispatchStatus =>
  status === "scheduled" || status === "published" ? status : "ready_to_publish";

const baselineStatus = computed(() => normalizeEditableStatus(props.record.status));
const isDirty = computed(
  () =>
    statusDraft.value !== baselineStatus.value || urlDraft.value.trim() !== (props.record.externalUrl ?? ""),
);

watch(
  () => [props.record.id, props.record.status, props.record.externalUrl] as const,
  ([id, status, externalUrl], prev) => {
    const wasDirty =
      prev !== undefined &&
      (statusDraft.value !== normalizeEditableStatus(prev[1]) || urlDraft.value.trim() !== (prev[2] ?? ""));
    if (id !== prev?.[0] || !wasDirty) {
      statusDraft.value = normalizeEditableStatus(status);
      urlDraft.value = externalUrl ?? "";
      editingUrl.value = false;
    }
  },
  { immediate: true },
);

const statusOptions = computed<Array<{ value: PublishDispatchStatus; label: string }>>(() => [
  { value: "published", label: t("spaces.publishing.statuses.published") },
  { value: "scheduled", label: t("spaces.publishing.statuses.scheduled") },
  { value: "ready_to_publish", label: t("spaces.publishing.center.shortStatuses.pending") },
]);

const isSelfNamedMark = computed(() => isSelfNamedPlatformMark(props.record.platformId));
const platformName = computed(() => t(PUBLISH_PLATFORM_LABEL_KEYS[props.record.platformId]));
const statusMeta = computed(() => resolvePublishStatusDisplay(props.record.status));
const statusPillBg = computed(() => {
  if (props.record.status === "published") return "bg-surface-success-subtle";
  if (props.record.status === "scheduled") return "bg-surface-accent-subtle";
  if (props.record.status === "failed") return "bg-surface-danger-subtle";
  return "bg-surface-warning-subtle";
});

const displayTitle = computed(
  () =>
    props.record.payload.title ||
    props.record.sources[0]?.sourceTitle ||
    props.record.payload.plainText.slice(0, 60),
);
const sourceBreadcrumb = computed(() => {
  const src = props.record.sources[0];
  if (!src) return null;
  const sameAsTitle = src.sourceTitle.trim() === displayTitle.value.trim();
  const label =
    props.record.spaceTitle && !sameAsTitle
      ? `${props.record.spaceTitle} · ${src.sourceTitle}`
      : props.record.spaceTitle || src.sourceTitle;
  return { nodeId: src.nodeId, label };
});
const compactDisplayUrl = computed(() => {
  const raw = (urlDraft.value || props.record.externalUrl || "").trim();
  return /^https?:\/\//iu.test(raw) ? withoutProtocol(raw) : raw;
});
const humanError = computed(() => describePublishError(props.record.errorMessage, t));

function saveStatus() {
  emit("confirmStatus", props.record, statusDraft.value, urlDraft.value.trim());
  editingUrl.value = false;
}

async function runUrlAction(kind: "open" | "copy") {
  const url = (urlDraft.value || props.record.externalUrl || "").trim();
  if (!url) return;
  try {
    if (kind === "open") await openExternalUrl(url);
    else {
      await writeDesktopClipboardText(url);
      toast.success(t("spaces.publishing.center.linkCopied"));
    }
  } catch (caught) {
    toast.error(getErrorMessage(caught));
  }
}
</script>

<template>
  <aside
    data-testid="publish-record-inspector"
    class="flex h-full min-h-0 flex-col border-l border-stroke-divider bg-surface-panel"
  >
    <header class="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-stroke-divider px-5">
      <div class="flex min-w-0 items-center gap-2" :title="isSelfNamedMark ? platformName : undefined">
        <SpacePublishPlatformMark :platform-id="record.platformId" class="size-4 shrink-0" />
        <span class="truncate text-label font-semibold text-fg-primary" :class="isSelfNamedMark && 'sr-only'">
          {{ platformName }}
        </span>
        <span
          class="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-caption-sm font-medium"
          :class="[statusPillBg, statusMeta.textClass]"
        >
          <span class="size-1.5 rounded-full" :class="statusMeta.dotClass" />
          <span>{{ t(statusMeta.labelKey) }}</span>
        </span>
      </div>
      <div class="flex shrink-0 items-center gap-1">
        <span class="text-caption-sm text-fg-tertiary tabular-nums">
          {{
            record.latestMetrics?.collectedAt
              ? t("spaces.publishing.center.metrics.syncedAt", {
                  time: formatShortDateTime(record.latestMetrics.collectedAt),
                })
              : formatShortDateTime(record.scheduledAt ?? record.publishedAt ?? record.updatedAt)
          }}
        </span>
        <UiIconButton size="sm" :label="t('common.close')" @click="emit('close')">
          <X class="size-3.5" />
        </UiIconButton>
      </div>
    </header>

    <UiScrollArea class="min-h-0 flex-1">
      <div class="flex flex-col">
        <div class="space-y-1.5 border-b border-stroke-divider px-5 py-4">
          <h2 class="line-clamp-2 text-title-sm font-semibold tracking-title text-fg-primary">
            {{ displayTitle }}
          </h2>
          <button
            v-if="sourceBreadcrumb"
            type="button"
            class="inline-flex max-w-full items-center gap-1.5 text-caption text-fg-secondary transition-colors hover:text-fg-primary"
            @click="emit('revealNode', record.spaceId, sourceBreadcrumb.nodeId)"
          >
            <FileText class="size-3.5 shrink-0 text-fg-tertiary" />
            <span class="truncate">{{ sourceBreadcrumb.label }}</span>
            <ArrowUpRight class="size-3 shrink-0 opacity-65" />
          </button>
        </div>

        <SpacePublishMetricsStrip :record="record" />

        <div
          v-if="humanError"
          class="border-b border-stroke-divider bg-surface-danger-subtle px-5 py-2.5 text-caption text-fg-danger"
        >
          {{ humanError }}
        </div>

        <form class="space-y-3 border-b border-stroke-divider px-5 py-4" @submit.prevent="saveStatus">
          <div class="flex items-center justify-between gap-2">
            <span class="text-caption font-medium text-fg-secondary">
              {{ t("spaces.publishing.center.confirmDialog.manualOverride") }}
            </span>
            <div
              role="group"
              :aria-label="t('spaces.publishing.center.confirmDialog.statusLabel')"
              class="inline-flex items-center rounded-md bg-surface-control/75 p-0.5"
            >
              <button
                v-for="opt in statusOptions"
                :key="opt.value"
                type="button"
                class="h-6 rounded-sm px-2 text-caption-sm font-medium transition-colors"
                :class="
                  statusDraft === opt.value
                    ? 'bg-surface-raised text-fg-primary shadow-control'
                    : 'text-fg-tertiary hover:text-fg-primary'
                "
                @click="statusDraft = opt.value"
              >
                {{ opt.label }}
              </button>
            </div>
          </div>

          <div v-if="compactDisplayUrl && !editingUrl" class="flex items-center justify-between gap-1.5">
            <button
              type="button"
              class="min-w-0 flex-1 truncate text-left font-mono text-caption text-fg-secondary transition-colors hover:text-fg-primary"
              :title="urlDraft || record.externalUrl || ''"
              @click="void runUrlAction('open')"
            >
              {{ compactDisplayUrl }}
            </button>
            <div class="flex shrink-0 items-center gap-0.5">
              <UiIconButton
                size="sm"
                :label="t('spaces.publishing.center.actions.copyLink')"
                tooltip
                @click="void runUrlAction('copy')"
              >
                <Copy class="size-3.5" />
              </UiIconButton>
              <UiIconButton size="sm" :label="t('common.edit')" tooltip @click="editingUrl = true">
                <Pencil class="size-3.5" />
              </UiIconButton>
              <UiIconButton
                size="sm"
                :label="t('spaces.publishing.history.openPost')"
                tooltip
                @click="void runUrlAction('open')"
              >
                <ExternalLink class="size-3.5" />
              </UiIconButton>
            </div>
          </div>

          <UiInput
            v-else
            v-model="urlDraft"
            type="url"
            class="font-mono text-caption"
            :placeholder="t('spaces.publishing.history.urlPlaceholder')"
          />

          <UiButton v-if="isDirty" type="submit" size="sm" variant="primary" class="w-full">
            {{ t("common.save") }}
          </UiButton>
        </form>

        <SpacePublishDiagnosticsSection :record="record" />
      </div>
    </UiScrollArea>

    <footer
      class="flex h-12 shrink-0 items-center justify-between gap-2 border-t border-stroke-divider bg-surface-panel px-5"
    >
      <div class="flex items-center gap-1">
        <UiButton size="sm" variant="ghost" :loading="syncing" @click="emit('syncOne', record)">
          <RefreshCw v-if="!syncing" class="size-3.5" />
          <span>{{ t("spaces.publishing.center.actions.syncRecord") }}</span>
        </UiButton>
        <UiIconButton
          size="sm"
          :label="t('common.delete')"
          tooltip
          class="text-fg-tertiary hover:bg-surface-danger-subtle hover:text-fg-danger"
          @click="emit('remove', record)"
        >
          <Trash2 class="size-3.5" />
        </UiIconButton>
      </div>

      <UiButton
        v-if="record.sources.length > 0"
        size="sm"
        variant="primary"
        @click="
          emit(
            'repurpose',
            record.spaceId,
            record.sources.map((s) => s.nodeId),
          )
        "
      >
        <span>{{ t("spaces.publishing.center.actions.publishMore") }}</span>
        <ArrowUpRight class="size-3.5" />
      </UiButton>
    </footer>
  </aside>
</template>
