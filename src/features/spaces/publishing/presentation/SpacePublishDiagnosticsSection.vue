<script setup lang="ts">
import { AlertCircle, CheckCircle2, ChevronRight, MinusCircle } from "@lucide/vue";
import { computed, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { toDesktopAssetUrl } from "../../../../foundation/desktop/asset-url";
import type { PublishRecord } from "../../../../shared/contracts/generated/spaces/PublishRecord";

const props = defineProps<{
  record: PublishRecord;
}>();

const { t } = useI18n();
const open = shallowRef(false);

watch(
  () => props.record.id,
  () => {
    open.value = false;
  },
);

const screenshotUrl = computed(() =>
  props.record.screenshotPath ? toDesktopAssetUrl(props.record.screenshotPath) : null,
);
const hasContent = computed(
  () =>
    props.record.diagnostics.length > 0 || Boolean(props.record.errorMessage) || Boolean(screenshotUrl.value),
);
</script>

<template>
  <div v-if="hasContent" class="border-t border-stroke-divider pt-3">
    <button
      type="button"
      class="flex w-full items-center gap-1.5 text-left text-caption-sm font-medium text-fg-secondary transition-colors hover:text-fg-primary"
      :aria-expanded="open"
      @click="open = !open"
    >
      <ChevronRight class="size-3.5 transition-transform duration-150" :class="open && 'rotate-90'" />
      <span>{{ t("spaces.publishing.center.diagnostics.title") }}</span>
    </button>

    <div v-if="open" class="mt-2.5 space-y-2.5">
      <p
        v-if="record.errorMessage"
        class="rounded-md bg-surface-muted px-2.5 py-2 font-mono text-caption-sm break-all text-fg-secondary"
      >
        {{ record.errorMessage }}
      </p>

      <div
        v-if="record.diagnostics.length > 0"
        class="divide-y divide-stroke-divider overflow-hidden rounded-lg border border-stroke-divider bg-surface-muted/40"
      >
        <div
          v-for="item in record.diagnostics"
          :key="item.field"
          class="flex items-start gap-2 px-2.5 py-1.5"
        >
          <CheckCircle2 v-if="item.status === 'verified'" class="mt-0.5 size-3 shrink-0 text-fg-success" />
          <MinusCircle
            v-else-if="item.status === 'skipped'"
            class="mt-0.5 size-3 shrink-0 text-fg-tertiary"
          />
          <AlertCircle v-else class="mt-0.5 size-3 shrink-0 text-fg-warning" />
          <div class="min-w-0 flex-1">
            <div class="flex items-center justify-between gap-2 text-caption-sm">
              <span class="font-mono text-fg-primary">{{ item.field }}</span>
              <span class="truncate text-fg-tertiary">
                {{ item.actualSummary || item.expectedSummary || item.status }}
              </span>
            </div>
            <p v-if="item.message" class="mt-0.5 text-caption-sm text-fg-secondary">
              {{ item.message }}
            </p>
          </div>
        </div>
      </div>

      <img
        v-if="screenshotUrl"
        :src="screenshotUrl"
        :alt="record.payload.title"
        class="max-h-56 w-full rounded-lg border border-stroke-divider object-contain"
      />
    </div>
  </div>
</template>
