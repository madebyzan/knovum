<script setup lang="ts">
import { AlertCircle, CheckCircle2, MinusCircle } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { toDesktopAssetUrl } from "../../../../foundation/desktop/asset-url";
import type { PublishRecord } from "../../../../shared/contracts/generated/spaces/PublishRecord";
import UiDialog from "../../../../shared/ui/UiDialog.vue";
import { PUBLISH_PLATFORM_LABEL_KEYS, PUBLISH_STATUS_LABEL_KEYS } from "../publish-labels";

const open = defineModel<boolean>("open", { required: true });

const props = defineProps<{
  record: PublishRecord | null;
}>();

const { t } = useI18n();

const screenshotUrl = computed(() =>
  props.record?.screenshotPath ? toDesktopAssetUrl(props.record.screenshotPath) : null,
);
</script>

<template>
  <UiDialog
    v-model:open="open"
    size="wide"
    :title="t('spaces.publishing.center.diagnostics.title')"
    :description="
      record
        ? `${t(PUBLISH_PLATFORM_LABEL_KEYS[record.platformId])} · ${t(PUBLISH_STATUS_LABEL_KEYS[record.status])}`
        : undefined
    "
  >
    <div v-if="record" class="space-y-4">
      <div
        v-if="record.errorMessage"
        class="rounded-md bg-surface-danger-subtle px-3 py-2 text-caption text-fg-danger"
      >
        {{ record.errorMessage }}
      </div>

      <div
        v-if="record.diagnostics.length > 0"
        class="overflow-hidden rounded-panel border border-stroke-divider bg-surface-muted/50"
      >
        <div
          v-for="item in record.diagnostics"
          :key="item.field"
          class="flex items-start gap-2.5 border-b border-stroke-divider px-3 py-2 last:border-b-0"
        >
          <CheckCircle2 v-if="item.status === 'verified'" class="mt-0.5 size-3.5 shrink-0 text-fg-success" />
          <MinusCircle
            v-else-if="item.status === 'skipped'"
            class="mt-0.5 size-3.5 shrink-0 text-fg-tertiary"
          />
          <AlertCircle v-else class="mt-0.5 size-3.5 shrink-0 text-fg-warning" />
          <div class="min-w-0 flex-1">
            <div class="flex items-center justify-between gap-2">
              <span class="font-mono text-caption font-medium text-fg-primary">
                {{ item.field }}
              </span>
              <span class="text-caption-sm text-fg-tertiary">
                {{ item.actualSummary || item.expectedSummary || item.status }}
              </span>
            </div>
            <p v-if="item.message" class="mt-0.5 text-caption-sm text-fg-secondary">
              {{ item.message }}
            </p>
          </div>
        </div>
      </div>

      <div v-if="screenshotUrl" class="space-y-1.5">
        <p class="text-caption-sm font-medium text-fg-secondary">
          {{ t("spaces.publishing.center.diagnostics.screenshot") }}
        </p>
        <div class="overflow-hidden rounded-panel border border-stroke-default bg-surface-muted">
          <img :src="screenshotUrl" :alt="record.payload.title" class="max-h-96 w-full object-contain" />
        </div>
      </div>

      <p
        v-if="record.diagnostics.length === 0 && !screenshotUrl && !record.errorMessage"
        class="py-6 text-center text-caption text-fg-tertiary"
      >
        {{ t("spaces.publishing.center.diagnostics.empty") }}
      </p>
    </div>
  </UiDialog>
</template>
