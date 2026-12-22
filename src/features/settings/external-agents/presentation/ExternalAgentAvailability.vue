<script setup lang="ts">
import { ShieldAlert, ShieldCheck, Terminal } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { AgentApprovalMode } from "../../../../shared/contracts/generated/ai/AgentApprovalMode";
import type { ArtifactDeliverable } from "../../../../shared/contracts/generated/ai/ArtifactDeliverable";
import type { ExternalAgentDescriptor } from "../../../../shared/contracts/generated/ai/ExternalAgentDescriptor";
import type { ExternalAgentInstallation } from "../../../../shared/contracts/generated/ai/ExternalAgentInstallation";
import type { ExternalAgentSettings } from "../../../../shared/contracts/generated/ai/ExternalAgentSettings";
import UiBadge from "../../../../shared/ui/UiBadge.vue";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiCheckbox from "../../../../shared/ui/UiCheckbox.vue";
import UiSelect from "../../../../shared/ui/UiSelect.vue";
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

const currentApprovalMode = computed<AgentApprovalMode>(
  () => props.configured?.approvalMode ?? "workspace_auto",
);
const declaredDeliverables = computed<readonly ArtifactDeliverable[]>(
  () => props.configured?.deliverables ?? [],
);

function toggleDeliverable(deliverable: ArtifactDeliverable, checked: boolean) {
  const next = new Set(declaredDeliverables.value);
  if (checked) next.add(deliverable);
  else next.delete(deliverable);
  emit("updatePolicy", { deliverables: [...next] });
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
          :model-value="currentApprovalMode"
          :label="t('settings.agents.policy.permissions.label')"
          :options="approvalModeOptions"
          class="w-48"
          size="sm"
          @update:model-value="emit('updatePolicy', { approvalMode: $event as AgentApprovalMode })"
        />
      </div>

      <div class="space-y-1.5 border-t border-stroke-divider pt-2.5">
        <p class="font-medium text-fg-primary">{{ t("settings.agents.policy.deliverables.label") }}</p>
        <p class="text-caption-sm text-fg-tertiary">
          {{ t("settings.agents.policy.deliverables.description") }}
        </p>
        <div class="flex flex-wrap items-center gap-4 pt-1">
          <label class="flex cursor-pointer items-center gap-2 text-fg-secondary">
            <UiCheckbox
              :model-value="declaredDeliverables.includes('image')"
              :label="t('settings.ai.models.kinds.image')"
              @update:model-value="toggleDeliverable('image', $event)"
            />
            <span>{{ t("settings.ai.models.kinds.image") }}</span>
          </label>
          <label class="flex cursor-pointer items-center gap-2 text-fg-secondary">
            <UiCheckbox
              :model-value="declaredDeliverables.includes('video')"
              :label="t('settings.ai.models.kinds.video')"
              @update:model-value="toggleDeliverable('video', $event)"
            />
            <span>{{ t("settings.ai.models.kinds.video") }}</span>
          </label>
        </div>
      </div>
    </div>
  </div>
</template>
