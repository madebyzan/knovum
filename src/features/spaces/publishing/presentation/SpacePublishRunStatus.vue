<script setup lang="ts">
import { Check, CircleAlert, Clock3, ExternalLink, LoaderCircle, X } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { openExternalUrl } from "../../../../foundation/desktop/opener";
import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { PublishDispatchStatus } from "../../../../shared/contracts/generated/spaces/PublishDispatchStatus";
import type { PublishFieldDiagnostic } from "../../../../shared/contracts/generated/spaces/PublishFieldDiagnostic";
import type { PublishJobUpdate } from "../../../../shared/contracts/generated/spaces/PublishJobUpdate";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import { toast } from "../../../../shared/ui/toast";
import { describePublishError } from "../publish-diagnostics";
import {
  isPublishStatusInFlight,
  isPublishStatusSuccess,
  isPublishStatusTerminal,
  platformLabelKey,
  PUBLISH_STATUS_LABEL_KEYS,
  resolvePublishStatusDisplay,
} from "../publish-labels";
import SpacePublishPlatformMark from "./SpacePublishPlatformMark.vue";

const FIELD_LABEL_KEYS: Record<string, string> = {
  title: "spaces.publishing.fields.title",
  body: "spaces.publishing.fields.body",
  post: "spaces.publishing.fields.post",
  images: "spaces.publishing.fields.images",
  media: "spaces.publishing.fields.media",
  video: "spaces.publishing.fields.video",
  cover: "spaces.publishing.fields.cover",
  digest: "spaces.publishing.fields.digest",
  tags: "spaces.publishing.fields.tags",
  schedule: "spaces.publishing.fields.schedule",
  upload: "spaces.publishing.fields.upload",
};

const props = defineProps<{
  updates: readonly PublishJobUpdate[];
  activePlatform: SocialPlatformId;
}>();

const emit = defineEmits<{
  selectPlatform: [platformId: SocialPlatformId];
  dismiss: [];
}>();

const { t } = useI18n();

const isBatch = computed(() => props.updates.length > 1);
const focusedUpdate = computed(
  () => props.updates.find((u) => u.platformId === props.activePlatform) ?? props.updates[0] ?? null,
);
const doneCount = computed(() => props.updates.filter((u) => isPublishStatusTerminal(u.status)).length);
const failedCount = computed(() => props.updates.filter((u) => u.status === "failed").length);
const hasActiveRun = computed(() => doneCount.value < props.updates.length);
const progressPercent = computed(() =>
  props.updates.length === 0 ? 0 : Math.max(8, Math.round((doneCount.value / props.updates.length) * 100)),
);

const batchHeaderLabel = computed(() => {
  if (hasActiveRun.value) {
    return t("spaces.publishing.runStatus.batchRunning", {
      done: doneCount.value,
      total: props.updates.length,
    });
  }
  if (failedCount.value > 0) {
    return t("spaces.publishing.runStatus.batchFailed", {
      done: doneCount.value - failedCount.value,
      total: props.updates.length,
      failed: failedCount.value,
    });
  }
  return t("spaces.publishing.runStatus.batchDone", {
    done: doneCount.value,
    total: props.updates.length,
  });
});

const focusedStatusDisplay = computed(() =>
  focusedUpdate.value ? resolvePublishStatusDisplay(focusedUpdate.value.status) : null,
);
const visibleDiagnostics = computed(() =>
  (focusedUpdate.value?.diagnostics ?? []).filter((diag) => diag.status !== "skipped"),
);
const focusedStatusMessage = computed(() => {
  const item = focusedUpdate.value;
  if (!item) return "";
  if (item.status === "failed") return describePublishError(item.errorMessage, t) ?? "";
  if (item.status === "ready_to_publish") return t("spaces.publishing.runStatus.readyHint");
  if (item.status === "partial_filled") return t("spaces.publishing.runStatus.partialHint");
  return item.stepMessage?.trim() ?? "";
});

function isStepRunning(status: PublishDispatchStatus): boolean {
  return isPublishStatusInFlight(status) && status !== "queued";
}

function isStepSuccess(status: PublishDispatchStatus): boolean {
  return isPublishStatusSuccess(status);
}

function fieldLabel(diag: PublishFieldDiagnostic): string {
  const direct = FIELD_LABEL_KEYS[diag.field];
  if (direct) return t(direct);
  const threadMatch = /^thread_(\d+)$/u.exec(diag.field);
  if (threadMatch) return `${t("spaces.publishing.fields.post")} ${threadMatch[1]}`;
  const mediaMatch = /^media_(\d+)$/u.exec(diag.field);
  if (mediaMatch) return `${t("spaces.publishing.fields.media")} ${mediaMatch[1]}`;
  return diag.field;
}

async function openPublishedUrl(raw?: string | null) {
  const url = raw?.trim();
  if (!url) return;
  try {
    await openExternalUrl(url);
  } catch (caught) {
    toast.error(getErrorMessage(caught));
  }
}
</script>

<template>
  <div
    v-if="focusedUpdate && focusedStatusDisplay"
    class="relative shrink-0 border-b border-stroke-divider bg-surface-panel px-4 py-2 text-caption select-none"
  >
    <div v-if="isBatch" class="flex items-center gap-2">
      <span
        class="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-caption-sm font-medium tabular-nums"
        :class="
          hasActiveRun
            ? 'bg-surface-accent-subtle text-fg-accent'
            : failedCount > 0
              ? 'bg-surface-danger-subtle text-fg-danger'
              : 'bg-surface-success-subtle text-fg-success'
        "
      >
        <LoaderCircle v-if="hasActiveRun" class="size-3 shrink-0 animate-spin" :stroke-width="2" />
        <CircleAlert v-else-if="failedCount > 0" class="size-3 shrink-0" :stroke-width="2" />
        <Check v-else class="size-3 shrink-0" :stroke-width="2.2" />
        <span>{{ batchHeaderLabel }}</span>
      </span>

      <div class="scrollbar-none flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
        <button
          v-for="item in updates"
          :key="item.recordId"
          type="button"
          class="inline-flex h-6.5 shrink-0 items-center gap-1.5 rounded-md px-2 text-caption-sm transition-all duration-140 outline-none focus-visible:ring-2 focus-visible:ring-stroke-focus"
          :class="
            item.platformId === activePlatform
              ? 'bg-surface-raised font-medium text-fg-primary shadow-xs ring-1 ring-stroke-strong/80'
              : 'bg-surface-control/70 text-fg-secondary hover:bg-surface-control-hover hover:text-fg-primary'
          "
          @click="emit('selectPlatform', item.platformId)"
        >
          <SpacePublishPlatformMark :platform-id="item.platformId" class="size-3 shrink-0" />
          <span class="whitespace-nowrap">{{ t(platformLabelKey(item.platformId)) }}</span>
          <LoaderCircle
            v-if="isStepRunning(item.status)"
            class="size-3 shrink-0 animate-spin text-fg-accent"
            :stroke-width="2"
          />
          <Clock3
            v-else-if="item.status === 'queued'"
            class="size-3 shrink-0 text-fg-tertiary"
            :stroke-width="1.75"
          />
          <Check
            v-else-if="isStepSuccess(item.status)"
            class="size-3 shrink-0 text-fg-success"
            :stroke-width="2.2"
          />
          <CircleAlert
            v-else-if="item.status === 'failed'"
            class="size-3 shrink-0 text-fg-danger"
            :stroke-width="2"
          />
          <span
            v-else
            aria-hidden="true"
            class="size-1.5 shrink-0 rounded-full"
            :class="resolvePublishStatusDisplay(item.status).dotClass"
          />
        </button>
      </div>

      <button
        type="button"
        class="grid size-6 shrink-0 place-items-center rounded-md text-fg-tertiary transition-colors hover:bg-surface-control-hover hover:text-fg-primary"
        :aria-label="t('common.close')"
        @click="emit('dismiss')"
      >
        <X class="size-3.5" :stroke-width="1.6" />
      </button>
    </div>

    <div
      class="flex flex-wrap items-center gap-2"
      :class="isBatch ? 'mt-1.5 border-t border-stroke-divider/60 pt-1.5' : ''"
    >
      <span
        class="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-caption-sm font-medium"
        :class="focusedStatusDisplay.badgeClass"
      >
        <LoaderCircle
          v-if="isStepRunning(focusedUpdate.status)"
          class="size-3 shrink-0 animate-spin"
          :stroke-width="2"
        />
        <span v-else class="size-1.5 rounded-full" :class="focusedStatusDisplay.dotClass" />
        <Transition name="status-swap" mode="out-in">
          <span :key="focusedUpdate.status">{{ t(PUBLISH_STATUS_LABEL_KEYS[focusedUpdate.status]) }}</span>
        </Transition>
      </span>

      <span v-if="focusedStatusMessage" class="min-w-0 truncate text-caption text-fg-secondary">
        {{ focusedStatusMessage }}
      </span>

      <button
        v-if="focusedUpdate.externalUrl"
        type="button"
        class="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-caption-sm font-medium text-fg-accent transition-colors hover:bg-surface-control-hover"
        @click="void openPublishedUrl(focusedUpdate.externalUrl)"
      >
        <span>{{ t("spaces.publishing.history.openPost") }}</span>
        <ExternalLink class="size-3 shrink-0" :stroke-width="1.75" />
      </button>

      <div v-if="visibleDiagnostics.length > 0" class="ml-auto flex flex-wrap items-center gap-1">
        <span
          v-for="diag in visibleDiagnostics"
          :key="diag.field"
          :title="diag.message || diag.actualSummary || undefined"
          class="inline-flex items-center gap-1 rounded-md bg-surface-muted px-1.5 py-0.5 text-caption-sm"
          :class="diag.status === 'verified' ? 'text-fg-secondary' : 'text-fg-danger'"
        >
          <Check
            v-if="diag.status === 'verified'"
            class="size-3 shrink-0 text-fg-success"
            :stroke-width="2"
          />
          <CircleAlert v-else class="size-3 shrink-0 text-fg-danger" :stroke-width="1.75" />
          <span>{{ fieldLabel(diag) }}</span>
        </span>
      </div>

      <button
        v-if="!isBatch"
        type="button"
        class="grid size-6 shrink-0 place-items-center rounded-md text-fg-tertiary transition-colors hover:bg-surface-control-hover hover:text-fg-primary"
        :class="visibleDiagnostics.length === 0 ? 'ml-auto' : ''"
        :aria-label="t('common.close')"
        @click="emit('dismiss')"
      >
        <X class="size-3.5" :stroke-width="1.6" />
      </button>
    </div>

    <div
      v-if="hasActiveRun"
      aria-hidden="true"
      class="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden bg-stroke-divider/50"
    >
      <div
        class="h-full bg-fg-accent/80 transition-[width] duration-300 ease-out"
        :style="{ width: `${progressPercent}%` }"
      />
    </div>
  </div>
</template>

<style scoped>
.status-swap-enter-active,
.status-swap-leave-active {
  transition: opacity 140ms var(--ease-standard);
}
.status-swap-enter-from,
.status-swap-leave-to {
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .status-swap-enter-active,
  .status-swap-leave-active {
    transition-duration: 0.01ms;
  }
}
</style>
