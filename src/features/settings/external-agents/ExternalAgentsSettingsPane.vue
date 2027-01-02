<script setup lang="ts">
import { CloudOff, RefreshCw } from "@lucide/vue";
import { storeToRefs } from "pinia";
import { computed, onMounted, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import { useAiSettingsStore } from "../../../foundation/ai/ai-settings-store";
import { syncRemoteRegistry } from "../../../foundation/ai/remote-registry";
import { resetAiSettings } from "../../../foundation/ai/settings-mutations";
import { useExecutionCatalogQuery } from "../../../foundation/ai/use-execution-catalog-query";
import { confirmAction } from "../../../foundation/confirm-action/confirm-action";
import { getErrorMessage } from "../../../foundation/errors/error-format";
import type { AgentApprovalMode } from "../../../shared/contracts/generated/ai/AgentApprovalMode";
import type { ExternalAgentKind } from "../../../shared/contracts/generated/ai/ExternalAgentKind";
import { toast } from "../../../shared/ui/toast";
import UiButton from "../../../shared/ui/UiButton.vue";
import UiSelect from "../../../shared/ui/UiSelect.vue";
import UiSettingsSection from "../../../shared/ui/UiSettingsSection.vue";
import {
  disableExternalAgent,
  enableExternalAgent,
  setBuiltinAgentApprovalMode,
  updateExternalAgent,
  type ExternalAgentPolicyPatch,
} from "../ai/execution-settings";
import PreferenceField from "../presentation/PreferenceField.vue";
import SettingsLoadFailure from "../presentation/SettingsLoadFailure.vue";
import { buildApprovalModeOptions } from "./approval-options";
import ExternalAgentsSettingsAction from "./ExternalAgentsSettingsAction.vue";
import ExternalAgentAvailability from "./presentation/ExternalAgentAvailability.vue";

const { t } = useI18n();
const aiStore = useAiSettingsStore();
const { settings, ready: aiReady, loadError: aiLoadError } = storeToRefs(aiStore);
const savingBuiltin = shallowRef(false);
const savingAgents = shallowRef<ReadonlySet<string>>(new Set());
const syncingRegistry = shallowRef(false);
const {
  data: executionCatalog,
  installationFetching: inspecting,
  descriptorPending,
  descriptorError,
  installationError,
  refetchDescriptors,
  refreshInstallations,
} = useExecutionCatalogQuery({ detectInstallations: true });
const agents = computed(() => executionCatalog.value?.agents ?? []);
const installations = computed(() => executionCatalog.value?.installations ?? []);
const ready = computed(() => aiReady.value && !descriptorPending.value);
const failure = computed(() =>
  aiLoadError.value
    ? { source: "ai" as const, cause: aiLoadError.value, canReset: true }
    : descriptorError.value
      ? { source: "catalog" as const, cause: descriptorError.value, canReset: false }
      : undefined,
);

const approvalModeOptions = computed(() => buildApprovalModeOptions(t));

function findInstallation(kind: ExternalAgentKind) {
  return installations.value.find((agentInstallation) => agentInstallation.kind === kind);
}
function findConfigured(kind: ExternalAgentKind) {
  return settings.value.desktopAgents.find((agent) => agent.kind === kind);
}
function isEnabled(kind: ExternalAgentKind) {
  return Boolean(findConfigured(kind)?.enabled);
}

async function updateBuiltinApproval(mode: string) {
  if (!ready.value || savingBuiltin.value) return;
  savingBuiltin.value = true;
  try {
    await setBuiltinAgentApprovalMode(mode as AgentApprovalMode);
  } catch (error) {
    toast.error(`${t("settings.general.saveFailed")}: ${getErrorMessage(error)}`);
  } finally {
    savingBuiltin.value = false;
  }
}

async function runAgentMutation(kind: ExternalAgentKind, task: () => Promise<void>) {
  if (!ready.value || savingAgents.value.has(kind)) return;
  const next = new Set(savingAgents.value);
  next.add(kind);
  savingAgents.value = next;
  try {
    await task();
  } catch (error) {
    toast.error(`${t("settings.general.saveFailed")}: ${getErrorMessage(error)}`);
  } finally {
    const after = new Set(savingAgents.value);
    after.delete(kind);
    savingAgents.value = after;
  }
}

function setEnabled(kind: ExternalAgentKind, enabled: boolean) {
  return runAgentMutation(kind, () => (enabled ? enableExternalAgent(kind) : disableExternalAgent(kind)));
}

function patchPolicy(kind: ExternalAgentKind, patch: ExternalAgentPolicyPatch) {
  return runAgentMutation(kind, () => updateExternalAgent(kind, patch));
}

async function syncAgentCatalog() {
  if (syncingRegistry.value) return;
  syncingRegistry.value = true;
  try {
    const outcome = await syncRemoteRegistry();
    if (outcome.status === "failed") {
      toast.error(outcome.error ?? t("settings.general.saveFailed"));
      return;
    }
    if (outcome.status === "disabled") {
      toast.info(t("settings.ai.connections.syncCatalogDisabled"));
      return;
    }
    await refetchDescriptors();
    const installationRefresh = await refreshInstallations();
    if (installationRefresh.error) toast.error(getErrorMessage(installationRefresh.error));
  } catch (error) {
    toast.error(getErrorMessage(error));
  } finally {
    syncingRegistry.value = false;
  }
}

async function load() {
  await aiStore.ensureLoaded();
  if (descriptorError.value) await refetchDescriptors();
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

onMounted(load);
</script>

<template>
  <div>
    <ExternalAgentsSettingsAction />
    <SettingsLoadFailure
      v-if="failure"
      :message="getErrorMessage(failure.cause)"
      :can-reset="failure.canReset"
      @retry="load"
      @reset="resetSection"
    />
    <div v-else class="grid gap-5" :class="!ready && 'pointer-events-none opacity-60'" :inert="!ready">
      <UiSettingsSection
        id="settings-builtin-agent"
        tabindex="-1"
        :title="t('settings.agents.builtin.title')"
        :description="t('settings.agents.builtin.description')"
      >
        <PreferenceField
          :label="t('settings.agents.policy.permissions.label')"
          :description="t('settings.agents.policy.permissions.description')"
        >
          <UiSelect
            :model-value="settings.builtinAgent.approvalMode"
            :label="t('settings.agents.policy.permissions.label')"
            :options="[...approvalModeOptions]"
            class="w-48"
            size="sm"
            data-testid="builtin-agent-approval-mode"
            @update:model-value="updateBuiltinApproval"
          />
        </PreferenceField>
      </UiSettingsSection>

      <UiSettingsSection
        id="settings-desktop-agents"
        tabindex="-1"
        :title="t('settings.agents.external.title')"
        :description="t('settings.agents.external.description')"
      >
        <div
          v-if="installationError"
          class="border-b border-stroke-warning/30 bg-surface-warning-subtle px-4 py-3"
        >
          <p class="text-caption text-fg-warning">{{ getErrorMessage(installationError) }}</p>
        </div>
        <div
          v-if="ready && !agents.length"
          data-testid="agents-registry-empty"
          role="status"
          class="flex flex-wrap items-center justify-between gap-3 px-4 py-4"
        >
          <div class="flex min-w-0 flex-1 items-start gap-2.5">
            <CloudOff class="mt-0.5 size-4 shrink-0 text-fg-tertiary" aria-hidden="true" />
            <div class="min-w-0 space-y-0.5">
              <p class="text-label font-medium text-fg-primary">
                {{ t("settings.agents.catalogUnavailable.title") }}
              </p>
              <p class="text-caption text-fg-secondary">
                {{ t("settings.agents.catalogUnavailable.description") }}
              </p>
            </div>
          </div>
          <UiButton
            size="sm"
            variant="secondary"
            :disabled="syncingRegistry"
            data-testid="agents-registry-sync-trigger"
            @click="syncAgentCatalog"
          >
            <RefreshCw class="size-3.5" :class="syncingRegistry && 'animate-spin'" />
            {{ t("settings.ai.connections.syncCatalog") }}
          </UiButton>
        </div>
        <div v-else class="divide-y divide-stroke-divider">
          <ExternalAgentAvailability
            v-for="agent in agents"
            :key="agent.kind"
            :agent="agent"
            :installation="findInstallation(agent.kind)"
            :configured="findConfigured(agent.kind)"
            :enabled="isEnabled(agent.kind)"
            :checking="inspecting"
            :check-failed="Boolean(installationError)"
            @toggle="setEnabled(agent.kind, $event)"
            @update-policy="patchPolicy(agent.kind, $event)"
          />
        </div>
      </UiSettingsSection>
    </div>
  </div>
</template>
