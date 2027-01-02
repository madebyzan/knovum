<script setup lang="ts">
import { RefreshCw } from "@lucide/vue";
import { shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import { syncRemoteRegistry } from "../../../foundation/ai/remote-registry";
import { useExecutionCatalogQuery } from "../../../foundation/ai/use-execution-catalog-query";
import { getErrorMessage } from "../../../foundation/errors/error-format";
import { toast } from "../../../shared/ui/toast";
import UiButton from "../../../shared/ui/UiButton.vue";
import UiSettingsHeaderActions from "../../../shared/ui/UiSettingsHeaderActions.vue";

const { t } = useI18n();
const catalog = useExecutionCatalogQuery();
const refreshing = shallowRef(false);

async function refresh() {
  if (refreshing.value) return;
  refreshing.value = true;
  try {
    try {
      const outcome = await syncRemoteRegistry();
      if (outcome.status === "failed") {
        toast.error(outcome.error ?? t("settings.general.saveFailed"));
      }
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
    await catalog.refetchDescriptors();
    const installationRefresh = await catalog.refreshInstallations();
    if (installationRefresh.error) toast.error(getErrorMessage(installationRefresh.error));
  } finally {
    refreshing.value = false;
  }
}
</script>

<template>
  <UiSettingsHeaderActions>
    <UiButton
      size="sm"
      variant="ghost"
      :disabled="refreshing || catalog.installationFetching.value"
      @click="refresh"
    >
      <RefreshCw
        class="size-3.5"
        :class="(refreshing || catalog.installationFetching.value) && 'animate-spin'"
      />
      {{ t("settings.agents.check") }}
    </UiButton>
  </UiSettingsHeaderActions>
</template>
