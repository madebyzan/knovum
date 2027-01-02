<script setup lang="ts">
import { RefreshCw } from "@lucide/vue";
import { storeToRefs } from "pinia";
import { useI18n } from "vue-i18n";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { toast } from "../../../../shared/ui/toast";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiSearchInput from "../../../../shared/ui/UiSearchInput.vue";
import { usePublishCenterStore } from "../publish-center-store";

const center = usePublishCenterStore();
const { query, syncing } = storeToRefs(center);
const { t } = useI18n();

async function handleSyncAll() {
  if (syncing.value) return;
  try {
    const res = await center.syncMetrics();
    if (res.targetCount === 0) {
      toast.info(t("spaces.publishing.center.sync.nothingToSync"));
      return;
    }
    toast.success(t("spaces.publishing.center.sync.started", { count: res.targetCount }));
  } catch (err) {
    toast.error(getErrorMessage(err));
  }
}
</script>

<template>
  <div class="relative flex min-w-0 flex-1 items-center justify-end gap-1">
    <UiIconButton
      size="sm"
      :label="t('spaces.publishing.center.sync.action')"
      :disabled="syncing"
      tooltip
      @click="void handleSyncAll()"
    >
      <RefreshCw class="size-3.5" :class="syncing && 'animate-spin'" :stroke-width="1.6" />
    </UiIconButton>
    <UiSearchInput
      v-model="query"
      size="sm"
      class="w-52"
      :label="t('spaces.publishing.center.searchPlaceholder')"
      :placeholder="t('spaces.publishing.center.searchPlaceholder')"
    />
  </div>
</template>
