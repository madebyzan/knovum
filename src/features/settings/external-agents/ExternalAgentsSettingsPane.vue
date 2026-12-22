<script setup lang="ts">
import { Bot } from "@lucide/vue";
import { storeToRefs } from "pinia";
import { computed, onMounted, shallowRef } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { useAiSettingsStore } from "../../../foundation/ai/ai-settings-store";
import { resetAiSettings } from "../../../foundation/ai/settings-mutations";
import { useExecutionCatalogQuery } from "../../../foundation/ai/use-execution-catalog-query";
import { confirmAction } from "../../../foundation/confirm-action/confirm-action";
import { getErrorMessage } from "../../../foundation/errors/error-format";
import type { AgentApprovalMode } from "../../../shared/contracts/generated/ai/AgentApprovalMode";
import type { ExternalAgentKind } from "../../../shared/contracts/generated/ai/ExternalAgentKind";
import UiSelect from "../../../shared/ui/UiSelect.vue";
import UiSettingsSection from "../../../shared/ui/UiSettingsSection.vue";
import {
  disableExternalAgent,
  enableExternalAgent,
  setBuiltinAgentApprovalMode,
  updateExternalAgent,
  type ExternalAgentPolicyPatch,
} from "../ai/execution-settings";
import SettingsLoadFailure from "../presentation/SettingsLoadFailure.vue";
import ExternalAgentsSettingsAction from "./ExternalAgentsSettingsAction.vue";
import ExternalAgentAvailability from "./presentation/ExternalAgentAvailability.vue";

const { t } = useI18n();
const aiStore = useAiSettingsStore();
const { settings, ready: aiReady, loadError: aiLoadError } = storeToRefs(aiStore);
const saving = shallowRef(false);
const {
  data: executionCatalog,
  installationFetching: inspecting,
  descriptorPending,
  descriptorError,
  installationError,
  refetchDescriptors,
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

const approvalModeOptions = computed(() => [
  {
    value: "read_only",
    label: t("settings.agents.policy.permissions.readOnly"),
    description: t("settings.agents.policy.permissions.readOnlyDesc"),
  },
  {
    value: "workspace_auto",
    label: t("settings.agents.policy.permissions.workspaceAuto"),
    description: t("settings.agents.policy.permissions.workspaceAutoDesc"),
  },
  {
    value: "full_access",
    label: t("settings.agents.policy.permissions.fullAccess"),
    description: t("settings.agents.policy.permissions.fullAccessDesc"),
  },
]);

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
  if (!ready.value || saving.value) return;
  saving.value = true;
  try {
    await setBuiltinAgentApprovalMode(mode as AgentApprovalMode);
  } catch (error) {
    toast.error(`${t("settings.general.saveFailed")}: ${getErrorMessage(error)}`);
  } finally {
    saving.value = false;
  }
}

async function setEnabled(kind: ExternalAgentKind, enabled: boolean) {
  if (!ready.value || saving.value) return;
  saving.value = true;
  try {
    if (enabled) await enableExternalAgent(kind);
    else await disableExternalAgent(kind);
  } catch (error) {
    toast.error(`${t("settings.general.saveFailed")}: ${getErrorMessage(error)}`);
  } finally {
    saving.value = false;
  }
}

async function patchPolicy(kind: ExternalAgentKind, patch: ExternalAgentPolicyPatch) {
  if (!ready.value || saving.value) return;
  saving.value = true;
  try {
    await updateExternalAgent(kind, patch);
  } catch (error) {
    toast.error(`${t("settings.general.saveFailed")}: ${getErrorMessage(error)}`);
  } finally {
    saving.value = false;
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
    <div
      v-else
      class="grid gap-5"
      :class="(!ready || saving) && 'pointer-events-none opacity-60'"
      :inert="!ready || saving"
    >
      <p class="max-w-2xl text-body text-fg-secondary">
        {{ t("settings.agents.description") }}
      </p>

      <UiSettingsSection
        id="settings-builtin-agent"
        tabindex="-1"
        :title="t('settings.agents.builtin.title')"
        :description="t('settings.agents.builtin.description')"
      >
        <div class="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div class="flex min-w-0 items-center gap-2.5">
            <Bot class="size-4 shrink-0 text-fg-accent" />
            <div class="min-w-0">
              <p class="text-label font-medium text-fg-primary">
                {{ t("settings.agents.policy.permissions.label") }}
              </p>
              <p class="text-caption-sm text-fg-tertiary">
                {{ t("settings.agents.policy.permissions.description") }}
              </p>
            </div>
          </div>
          <UiSelect
            :model-value="settings.builtinAgent.approvalMode"
            :label="t('settings.agents.policy.permissions.label')"
            :options="approvalModeOptions"
            class="w-48"
            size="sm"
            data-testid="builtin-agent-approval-mode"
            @update:model-value="updateBuiltinApproval"
          />
        </div>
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
        <div class="divide-y divide-stroke-divider">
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
