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
    class="mx-4 mb-2.5 flex items-center justify-between gap-3 rounded-md bg-surface-muted px-2.5 py-1.5 text-caption"
    @mouseenter="emit('pauseAutoHide')"
  >
    <span class="flex min-w-0 items-center gap-2 text-fg-primary">
      <CheckCircle2 :stroke-width="1.75" class="size-3.5 shrink-0 text-fg-success" />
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
    <span v-if="!receipt.undone" class="flex shrink-0 items-center gap-1.5">
      <button
        v-if="undoAvailable"
        type="button"
        data-testid="qc-undo-button"
        class="inline-flex h-6 items-center gap-1 rounded-md px-2 text-fg-secondary transition-colors duration-150 ease-standard hover:bg-surface-control-hover hover:text-fg-primary"
        @click="emit('undo')"
      >
        <RotateCcw :stroke-width="1.75" class="size-3" />
        {{ t("common.undo") }}
      </button>
      <button
        type="button"
        data-testid="qc-open-button"
        class="inline-flex h-6 items-center gap-1 rounded-md bg-surface-raised px-2 font-medium text-fg-primary shadow-control transition-colors duration-150 ease-standard hover:bg-surface-control-hover"
        @click="emit('openInMainWindow')"
      >
        {{ t("quickCapture.actions.openInApp") }}
        <ArrowUpRight :stroke-width="1.75" class="size-3" />
      </button>
    </span>
  </div>
</template>
