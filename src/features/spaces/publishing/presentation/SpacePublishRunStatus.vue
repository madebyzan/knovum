<script setup lang="ts">
import { Check, CircleAlert, ExternalLink, X } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { openExternalUrl } from "../../../../foundation/desktop/opener";
import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { PublishFieldDiagnostic } from "../../../../shared/contracts/generated/spaces/PublishFieldDiagnostic";
import type { PublishJobUpdate } from "../../../../shared/contracts/generated/spaces/PublishJobUpdate";
import { toast } from "../../../../shared/ui/toast";
import { describePublishError } from "../publish-diagnostics";
import { PUBLISH_STATUS_LABEL_KEYS, resolvePublishStatusDisplay } from "../publish-labels";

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
  update: PublishJobUpdate;
}>();

const emit = defineEmits<{
  dismiss: [];
}>();

const { t } = useI18n();

const statusDisplay = computed(() => resolvePublishStatusDisplay(props.update.status));
const visibleDiagnostics = computed(() =>
  props.update.diagnostics.filter((diag) => diag.status !== "skipped"),
);

const summaryText = computed(() => {
  if (props.update.status === "failed") {
    return describePublishError(props.update.errorMessage, t) ?? "";
  }
  if (props.update.status === "ready_to_publish") {
    return t("spaces.publishing.runStatus.readyHint");
  }
  if (props.update.status === "partial_filled") {
    return t("spaces.publishing.runStatus.partialHint");
  }
  return "";
});

function fieldLabel(diag: PublishFieldDiagnostic): string {
  const direct = FIELD_LABEL_KEYS[diag.field];
  if (direct) return t(direct);
  const threadMatch = /^thread_(\d+)$/u.exec(diag.field);
  if (threadMatch) return `${t("spaces.publishing.fields.post")} ${threadMatch[1]}`;
  const mediaMatch = /^media_(\d+)$/u.exec(diag.field);
  if (mediaMatch) return `${t("spaces.publishing.fields.media")} ${mediaMatch[1]}`;
  return diag.field;
}

async function openPublishedUrl() {
  const url = props.update.externalUrl?.trim();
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
    class="flex shrink-0 flex-wrap items-center gap-2 border-b border-stroke-divider bg-surface-panel px-4 py-1.5 text-caption"
  >
    <span
      class="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-caption-sm font-medium"
      :class="statusDisplay.badgeClass"
    >
      <span class="size-1.5 rounded-full" :class="statusDisplay.dotClass" />
      <span>{{ t(PUBLISH_STATUS_LABEL_KEYS[update.status]) }}</span>
    </span>

    <span v-if="summaryText" class="min-w-0 truncate text-caption text-fg-secondary">
      {{ summaryText }}
    </span>

    <button
      v-if="update.externalUrl"
      type="button"
      class="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-caption-sm font-medium text-fg-accent transition-colors hover:bg-surface-control-hover"
      @click="void openPublishedUrl()"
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
        <Check v-if="diag.status === 'verified'" class="size-3 shrink-0 text-fg-success" :stroke-width="2" />
        <CircleAlert v-else class="size-3 shrink-0 text-fg-danger" :stroke-width="1.75" />
        <span>{{ fieldLabel(diag) }}</span>
      </span>
    </div>

    <button
      type="button"
      class="grid size-6 shrink-0 place-items-center rounded-md text-fg-tertiary transition-colors hover:bg-surface-control-hover hover:text-fg-primary"
      :class="visibleDiagnostics.length === 0 ? 'ml-auto' : ''"
      :aria-label="t('common.close')"
      @click="emit('dismiss')"
    >
      <X class="size-3.5" :stroke-width="1.6" />
    </button>
  </div>
</template>
