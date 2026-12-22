<script setup lang="ts">
import { ShieldAlert, ShieldCheck, Terminal } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { ExternalAgentCapability } from "../../../../shared/contracts/generated/ai/ExternalAgentCapability";
import type { ExternalAgentDescriptor } from "../../../../shared/contracts/generated/ai/ExternalAgentDescriptor";
import type { ExternalAgentInstallation } from "../../../../shared/contracts/generated/ai/ExternalAgentInstallation";
import type { ExternalAgentPermissionPolicy } from "../../../../shared/contracts/generated/ai/ExternalAgentPermissionPolicy";
import type { ExternalAgentSettings } from "../../../../shared/contracts/generated/ai/ExternalAgentSettings";
import UiBadge from "../../../../shared/ui/UiBadge.vue";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiCheckbox from "../../../../shared/ui/UiCheckbox.vue";
import UiSelect from "../../../../shared/ui/UiSelect.vue";
import UiSwitch from "../../../../shared/ui/UiSwitch.vue";
import type { ExternalAgentPolicyPatch } from "../../ai/execution-settings";
import AgentConnectionHelp from "./AgentConnectionHelp.vue";

const props = defineProps<{
  agent: ExternalAgentDescriptor;
  installation?: ExternalAgentInstallation | undefined;
  configured?: ExternalAgentSettings | undefined;
  enabled: boolean;
  checking: boolean;
  checkFailed: boolean;
}>();
const emit = defineEmits<{
  toggle: [enabled: boolean];
  updatePolicy: [patch: ExternalAgentPolicyPatch];
}>();
const { t } = useI18n();

const available = computed(
  () => Boolean(props.installation?.executablePath) && !props.checking && !props.checkFailed,
);
const needsSetup = computed(() =>
  Boolean(props.installation && !props.installation.executablePath && !props.checking),
);

const statusMessageKey = computed(() => {
  if (props.checking) return "settings.agents.status.checking";
  if (props.checkFailed) return "settings.agents.status.checkFailed";
  if (!props.installation) return "settings.agents.status.checking";
  if (!props.installation.executablePath) {
    return props.installation.detected
      ? "settings.agents.entry.applicationOnly"
      : "settings.agents.entry.missing";
  }
  return "settings.agents.entry.commandDetected";
});

const sandboxStatus = computed(() => props.installation?.sandboxStatus);

const permissionOptions = computed(() => [
  { value: "ask", label: t("settings.agents.policy.permissions.ask") },
  { value: "workspace_scoped", label: t("settings.agents.policy.permissions.workspaceScoped") },
  { value: "read_only", label: t("settings.agents.policy.permissions.readOnly") },
]);

const currentPolicy = computed<ExternalAgentPermissionPolicy>(
  () => props.configured?.permissionPolicy ?? "ask",
);
const downgradeOnUntrusted = computed(() => props.configured?.downgradeOnUntrusted ?? true);
const declaredCapabilities = computed<readonly ExternalAgentCapability[]>(
  () => props.configured?.capabilities ?? [],
);

function toggleCapability(capability: ExternalAgentCapability, checked: boolean) {
  const next = new Set(declaredCapabilities.value);
  if (checked) next.add(capability);
  else next.delete(capability);
  emit("updatePolicy", { capabilities: [...next] });
}
</script>

<template>
  <div class="space-y-3 px-4 py-3">
    <div class="flex items-center justify-between gap-4">
      <div class="flex min-w-0 items-center gap-2">
        <Terminal class="size-3.5 shrink-0 text-fg-secondary" />
        <span class="truncate text-label font-medium text-fg-primary">{{ agent.displayName }}</span>
        <UiBadge
          v-if="sandboxStatus?.status === 'enforced'"
          variant="success"
          size="sm"
          data-testid="agent-sandbox-enforced"
        >
          <ShieldCheck class="size-3" />
          {{ t("settings.agents.sandbox.enforced", { backend: sandboxStatus.backend }) }}
        </UiBadge>
        <UiBadge
          v-else-if="sandboxStatus?.status === 'unavailable'"
          variant="danger"
          size="sm"
          :title="sandboxStatus.reason"
          data-testid="agent-sandbox-unavailable"
        >
          <ShieldAlert class="size-3" />
          {{ t("settings.agents.sandbox.unavailable") }}
        </UiBadge>
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <AgentConnectionHelp v-if="needsSetup" :agent="agent" :label="t(statusMessageKey)" />
        <UiBadge v-else :variant="available ? 'success' : 'neutral'" size="sm">
          {{ t(statusMessageKey) }}
        </UiBadge>
        <UiButton
          size="sm"
          :variant="enabled ? 'ghost' : 'secondary'"
          :disabled="!enabled && !available"
          @click="emit('toggle', !enabled)"
        >
          {{ t(enabled ? "settings.agents.disable" : "settings.agents.enable") }}
        </UiButton>
      </div>
    </div>

    <div
      v-if="enabled"
      class="grid gap-3 rounded-lg border border-stroke-divider bg-surface-panel/70 p-3 text-caption"
    >
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="min-w-0">
          <p class="font-medium text-fg-primary">{{ t("settings.agents.policy.permissions.label") }}</p>
          <p class="text-caption-sm text-fg-tertiary">
            {{ t("settings.agents.policy.permissions.description") }}
          </p>
        </div>
        <UiSelect
          :model-value="currentPolicy"
          :label="t('settings.agents.policy.permissions.label')"
          :options="permissionOptions"
          class="w-44"
          size="sm"
          @update:model-value="
            emit('updatePolicy', { permissionPolicy: $event as ExternalAgentPermissionPolicy })
          "
        />
      </div>

      <div class="flex items-center justify-between gap-3 border-t border-stroke-divider pt-2.5">
        <div class="min-w-0">
          <p class="font-medium text-fg-primary">{{ t("settings.agents.policy.taintDowngrade.label") }}</p>
          <p class="text-caption-sm text-fg-tertiary">
            {{ t("settings.agents.policy.taintDowngrade.description") }}
          </p>
        </div>
        <UiSwitch
          :model-value="downgradeOnUntrusted"
          :label="t('settings.agents.policy.taintDowngrade.label')"
          @update:model-value="emit('updatePolicy', { downgradeOnUntrusted: $event })"
        />
      </div>

      <div class="space-y-1.5 border-t border-stroke-divider pt-2.5">
        <p class="font-medium text-fg-primary">{{ t("settings.agents.policy.mediaDelegation.label") }}</p>
        <p class="text-caption-sm text-fg-tertiary">
          {{ t("settings.agents.policy.mediaDelegation.description") }}
        </p>
        <div class="flex flex-wrap items-center gap-4 pt-1">
          <label class="flex cursor-pointer items-center gap-2 text-fg-secondary">
            <UiCheckbox
              :model-value="declaredCapabilities.includes('image-generation')"
              :label="t('settings.ai.models.capabilities.image')"
              @update:model-value="toggleCapability('image-generation', $event)"
            />
            <span>{{ t("settings.ai.models.capabilities.image") }}</span>
          </label>
          <label class="flex cursor-pointer items-center gap-2 text-fg-secondary">
            <UiCheckbox
              :model-value="declaredCapabilities.includes('video-generation')"
              :label="t('settings.ai.models.capabilities.video')"
              @update:model-value="toggleCapability('video-generation', $event)"
            />
            <span>{{ t("settings.ai.models.capabilities.video") }}</span>
          </label>
        </div>
      </div>
    </div>
  </div>
</template>
