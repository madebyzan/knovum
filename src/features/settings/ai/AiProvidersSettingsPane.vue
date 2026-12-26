<script setup lang="ts">
import { RefreshCw } from "@lucide/vue";
import { useQuery, useQueryClient } from "@tanstack/vue-query";
import { storeToRefs } from "pinia";
import { computed, onMounted, shallowRef } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { useAiSettingsStore } from "../../../foundation/ai/ai-settings-store";
import { syncRemoteRegistry } from "../../../foundation/ai/remote-registry";
import { resetAiSettings } from "../../../foundation/ai/settings-mutations";
import { agentDescriptorsQueryOptions } from "../../../foundation/ai/use-execution-catalog-query";
import { confirmAction } from "../../../foundation/confirm-action/confirm-action";
import { getErrorMessage } from "../../../foundation/errors/error-format";
import UiButton from "../../../shared/ui/UiButton.vue";
import UiSettingsHeaderActions from "../../../shared/ui/UiSettingsHeaderActions.vue";
import UiSpinner from "../../../shared/ui/UiSpinner.vue";
import SettingsLoadFailure from "../presentation/SettingsLoadFailure.vue";
import AiConnectionsSettings from "./connections/presentation/AiConnectionsSettings.vue";
import { loadProviderDescriptors } from "./providers";

const PROVIDER_CATALOG_KEY = ["integrations", "provider-descriptors"] as const;

const { t } = useI18n();
const queryClient = useQueryClient();
const aiStore = useAiSettingsStore();
const { settings, ready: aiReady, loadError } = storeToRefs(aiStore);
const syncing = shallowRef(false);
const catalog = useQuery({
  queryKey: PROVIDER_CATALOG_KEY,
  queryFn: loadProviderDescriptors,
  staleTime: 30_000,
});
const providers = computed(() => catalog.data.value ?? []);
const failure = computed(() =>
  loadError.value
    ? { cause: loadError.value, canReset: true }
    : catalog.error.value
      ? { cause: catalog.error.value, canReset: false }
      : undefined,
);
const ready = computed(() => aiReady.value && !catalog.isPending.value);

async function reload() {
  await Promise.all([aiStore.ensureLoaded(), catalog.refetch()]);
}

async function syncCatalog() {
  if (syncing.value) return;
  syncing.value = true;
  try {
    const outcome = await syncRemoteRegistry();
    if (outcome.status === "failed") {
      toast.error(outcome.error ?? t("settings.general.saveFailed"));
      return;
    }
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: PROVIDER_CATALOG_KEY }),
      queryClient.invalidateQueries({ queryKey: agentDescriptorsQueryOptions.queryKey }),
      queryClient.invalidateQueries({ queryKey: ["ai", "model-spec"] }),
    ]);
    if (outcome.status === "updated") {
      toast.success(
        t("settings.ai.connections.syncCatalogDone", {
          providers: outcome.providerCount,
          models: outcome.modelCount,
        }),
      );
    } else if (outcome.status === "up_to_date") {
      toast.success(t("settings.ai.connections.syncCatalogUpToDate"));
    } else if (outcome.status === "disabled") {
      toast.info(t("settings.ai.connections.syncCatalogDisabled"));
    }
  } catch (error) {
    toast.error(getErrorMessage(error));
  } finally {
    syncing.value = false;
  }
}

async function resetSection() {
  const confirmed = await confirmAction({
    title: t("settings.general.reset.action"),
    description: t("settings.general.reset.confirmation"),
    confirmLabel: t("settings.general.reset.action"),
    danger: true,
  });
  if (!confirmed) return;
  await resetAiSettings();
}

onMounted(reload);
</script>

<template>
  <section data-testid="ai-providers-settings-pane" class="min-w-0">
    <UiSettingsHeaderActions>
      <UiButton size="sm" variant="ghost" :disabled="syncing" @click="syncCatalog">
        <RefreshCw class="size-3.5" :class="syncing && 'animate-spin'" />
        {{ t("settings.ai.connections.syncCatalog") }}
      </UiButton>
    </UiSettingsHeaderActions>
    <SettingsLoadFailure
      v-if="failure"
      :message="getErrorMessage(failure.cause)"
      :can-reset="failure.canReset"
      @retry="reload"
      @reset="resetSection"
    />
    <div v-else-if="ready">
      <p class="mb-4 max-w-2xl text-body text-fg-secondary">{{ t("settings.ai.overview.description") }}</p>
      <AiConnectionsSettings
        :connections="settings.connections"
        :desktop-agents="settings.desktopAgents"
        :providers="providers"
        :defaults="settings.defaults"
        :syncing-catalog="syncing"
        @sync-catalog="syncCatalog"
      />
    </div>
    <div v-else class="flex items-center gap-2 text-caption text-fg-secondary" role="status">
      <UiSpinner size="sm" />{{ t("common.loading") }}
    </div>
  </section>
</template>
