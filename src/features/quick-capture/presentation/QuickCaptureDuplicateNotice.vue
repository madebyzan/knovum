<script setup lang="ts">
import { AlertCircle, ArrowUpRight } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import type { DuplicateNodeMatch } from "../../../shared/contracts/generated/spaces/DuplicateNodeMatch";

defineProps<{
  duplicate: DuplicateNodeMatch | null;
}>();

const emit = defineEmits<{
  openDuplicate: [spaceId: string, nodeId: string];
}>();

const { t } = useI18n();
</script>

<template>
  <div
    class="qc-collapse"
    :class="duplicate ? 'grid-rows-[1fr] opacity-100' : 'pointer-events-none grid-rows-[0fr] opacity-0'"
  >
    <div class="overflow-hidden">
      <div
        v-if="duplicate"
        data-testid="qc-duplicate-banner"
        class="flex h-8 min-w-0 items-center justify-between gap-2 border-t border-stroke-divider bg-surface-warning-subtle/60 px-4 text-caption text-fg-warning"
      >
        <span class="flex min-w-0 items-center gap-1.5">
          <AlertCircle :stroke-width="1.65" class="size-3.5 shrink-0" />
          <span class="truncate">
            {{ t("quickCapture.intelligence.duplicateIn", { space: duplicate.spaceTitle }) }}
          </span>
        </span>
        <button
          type="button"
          class="inline-flex shrink-0 items-center gap-0.5 font-medium underline-offset-2 hover:underline"
          @click="emit('openDuplicate', duplicate.spaceId, duplicate.nodeId)"
        >
          {{ t("quickCapture.actions.openExisting") }}
          <ArrowUpRight :stroke-width="1.75" class="size-3" />
        </button>
      </div>
    </div>
  </div>
</template>
