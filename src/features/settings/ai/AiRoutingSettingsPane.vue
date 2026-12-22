<script setup lang="ts">
import { storeToRefs } from "pinia";
import { onMounted } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { toast } from "vue-sonner";

import type { RoutingSlotKey } from "../../../foundation/ai/ai-execution";
import { useAiSettingsStore } from "../../../foundation/ai/ai-settings-store";
import { resetAiSettings } from "../../../foundation/ai/settings-mutations";
import { confirmAction } from "../../../foundation/confirm-action/confirm-action";
import { getErrorMessage } from "../../../foundation/errors/error-format";
import type { RouteFallbackPolicy } from "../../../shared/contracts/generated/ai/RouteFallbackPolicy";
import type { TaskTarget } from "../../../shared/contracts/generated/ai/TaskTarget";
import UiSpinner from "../../../shared/ui/UiSpinner.vue";
import SettingsLoadFailure from "../presentation/SettingsLoadFailure.vue";
import { setDefaultExecutionTarget, setRouteFallbackPolicy } from "./execution-settings";
import AiRoutingSettings from "./models/presentation/AiRoutingSettings.vue";

const { t } = useI18n();
const router = useRouter();
const route = useRoute();
const aiStore = useAiSettingsStore();
const { settings, ready, loadError } = storeToRefs(aiStore);

async function updateDefaultRoute(key: RoutingSlotKey, target: TaskTarget | null) {
  try {
    await setDefaultExecutionTarget(key, target);
  } catch (error) {
    toast.error(`${t("settings.general.saveFailed")}: ${getErrorMessage(error)}`);
  }
}

async function updateFallbackPolicy(policy: RouteFallbackPolicy) {
  try {
    await setRouteFallbackPolicy(policy);
  } catch (error) {
    toast.error(`${t("settings.general.saveFailed")}: ${getErrorMessage(error)}`);
  }
}

async function reload() {
  await aiStore.ensureLoaded();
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

function handleRequestModelCreation() {
  void router.push({
    path: route.path,
    query: { ...route.query, pane: "aiProviders", setting: "settings-ai-providers" },
  });
}

onMounted(reload);
</script>

<template>
  <section data-testid="ai-routing-settings-pane" class="min-w-0">
    <SettingsLoadFailure
      v-if="loadError"
      :message="getErrorMessage(loadError)"
      can-reset
      @retry="reload"
      @reset="resetSection"
    />
    <div v-else-if="ready">
      <p class="mb-4 max-w-2xl text-body text-fg-secondary">
        {{ t("settings.routing.description") }}
      </p>
      <AiRoutingSettings
        :defaults="settings.defaults"
        :connections="settings.connections"
        :desktop-agents="settings.desktopAgents"
        @request-model-creation="handleRequestModelCreation"
        @update-route="updateDefaultRoute"
        @update-fallback-policy="updateFallbackPolicy"
      />
    </div>
    <div v-else class="flex items-center gap-2 text-caption text-fg-secondary" role="status">
      <UiSpinner size="sm" />{{ t("common.loading") }}
    </div>
  </section>
</template>
