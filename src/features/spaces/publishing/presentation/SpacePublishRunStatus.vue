<script setup lang="ts">
import { useI18n } from "vue-i18n";

import type { PublishJobUpdate } from "../../../../shared/contracts/generated/spaces/PublishJobUpdate";
import { PUBLISH_STATUS_LABEL_KEYS } from "../publish-labels";

defineProps<{
  update: PublishJobUpdate;
}>();

const { t } = useI18n();
</script>

<template>
  <div
    class="flex shrink-0 flex-wrap items-center gap-2 border-b border-stroke-divider bg-surface-panel px-5 py-2 text-caption"
  >
    <span class="rounded-full bg-surface-accent-subtle px-2 py-0.5 font-medium text-fg-accent">
      {{ t(PUBLISH_STATUS_LABEL_KEYS[update.status]) }}
    </span>
    <span class="min-w-0 truncate text-fg-secondary">
      {{ update.stepMessage || update.errorMessage || "" }}
    </span>
    <div v-if="update.diagnostics.length > 0" class="ml-auto flex flex-wrap gap-1.5">
      <span
        v-for="diag in update.diagnostics"
        :key="diag.field"
        class="rounded-md px-1.5 py-0.5 text-caption-sm tabular-nums"
        :class="
          diag.status === 'verified'
            ? 'bg-surface-muted text-fg-success'
            : diag.status === 'skipped'
              ? 'bg-surface-muted text-fg-tertiary'
              : 'bg-surface-muted text-fg-danger'
        "
      >
        {{ diag.field }}: {{ diag.actualSummary || diag.status }}
      </span>
    </div>
  </div>
</template>
