<script setup lang="ts">
import { ArrowUpRight, CheckCircle2, RotateCcw } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { canUndoCaptureReceipt, type CaptureReceipt } from "../quick-capture-submission";

const props = defineProps<{
  receipt: CaptureReceipt;
}>();

const emit = defineEmits<{
  undo: [];
  openInMainWindow: [];
  pauseAutoHide: [];
}>();

const { t } = useI18n();
const undoAvailable = computed(() => canUndoCaptureReceipt(props.receipt));
const savedCountSuffix = computed(() =>
  props.receipt.outcomes.length > 1 ? ` (${props.receipt.outcomes.length})` : "",
);
</script>

<template>
  <div
    data-testid="qc-status-toast"
    class="mx-4 mb-2 flex items-center justify-between gap-3 rounded-lg border border-stroke-default bg-surface-muted px-3 py-2 text-caption"
    @mouseenter="emit('pauseAutoHide')"
  >
    <span class="flex min-w-0 items-center gap-2 text-fg-primary">
      <CheckCircle2 class="size-3.5 shrink-0 text-fg-success" />
      <span class="truncate">
        {{
          receipt.undone
            ? t("quickCapture.status.undone")
            : receipt.primaryOutcome.alreadyExists && receipt.outcomes.length === 1
              ? t("quickCapture.status.alreadyExists", { destination: receipt.destinationLabel })
              : `${t("quickCapture.status.savedTo", { destination: receipt.destinationLabel })}${savedCountSuffix}`
        }}
      </span>
    </span>
    <span v-if="!receipt.undone" class="flex shrink-0 items-center gap-2">
      <button
        v-if="undoAvailable"
        type="button"
        data-testid="qc-undo-button"
        class="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-fg-secondary transition-colors hover:bg-surface-control-hover hover:text-fg-primary"
        @click="emit('undo')"
      >
        <RotateCcw class="size-3" />
        {{ t("common.undo") }}
      </button>
      <button
        type="button"
        data-testid="qc-open-button"
        class="inline-flex items-center gap-1 rounded bg-surface-panel px-1.5 py-0.5 font-medium text-fg-primary shadow-2xs transition-colors hover:bg-surface-control-hover"
        @click="emit('openInMainWindow')"
      >
        {{ t("quickCapture.actions.openInApp") }}
        <ArrowUpRight class="size-3" />
      </button>
    </span>
  </div>
</template>
