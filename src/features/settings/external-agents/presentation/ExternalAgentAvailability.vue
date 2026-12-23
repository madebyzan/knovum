<script setup lang="ts">
import { Check, Film, Image as ImageIcon, ShieldAlert, ShieldCheck, Terminal } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { AgentApprovalMode } from "../../../../shared/contracts/generated/ai/AgentApprovalMode";
import type { ArtifactDeliverable } from "../../../../shared/contracts/generated/ai/ArtifactDeliverable";
import type { ExternalAgentDescriptor } from "../../../../shared/contracts/generated/ai/ExternalAgentDescriptor";
import type { ExternalAgentInstallation } from "../../../../shared/contracts/generated/ai/ExternalAgentInstallation";
import type { ExternalAgentSettings } from "../../../../shared/contracts/generated/ai/ExternalAgentSettings";
import UiBadge from "../../../../shared/ui/UiBadge.vue";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiSelect from "../../../../shared/ui/UiSelect.vue";
import type { ExternalAgentPolicyPatch } from "../../ai/execution-settings";
import { buildApprovalModeOptions } from "../approval-options";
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
const approvalModeOptions = computed(() => [...buildApprovalModeOptions(t)]);

const currentApprovalMode = computed<AgentApprovalMode>(
  () => props.configured?.approvalMode ?? "workspace_auto",
);
const declaredDeliverables = computed<readonly ArtifactDeliverable[]>(
  () => props.configured?.deliverables ?? [],
);

const deliverableChoices = computed(() => [
  { value: "image" as const, label: t("settings.ai.models.kinds.image"), icon: ImageIcon },
  { value: "video" as const, label: t("settings.ai.models.kinds.video"), icon: Film },
]);

function toggleDeliverable(deliverable: ArtifactDeliverable) {
  const next = new Set(declaredDeliverables.value);
  if (next.has(deliverable)) next.delete(deliverable);
  else next.add(deliverable);
  emit("updatePolicy", { deliverables: [...next] });
}
</script>

<template>
  <div>
    <div class="flex items-center justify-between gap-4 px-4 py-3">
      <div class="flex min-w-0 items-center gap-2.5">
        <Terminal class="size-4 shrink-0 text-fg-secondary" />
        <span class="truncate text-body-lg font-medium text-fg-primary">{{ agent.displayName }}</span>
        <UiBadge
          v-if="enabled && sandboxStatus?.status === 'enforced'"
          variant="neutral"
          size="sm"
          class="gap-1 border border-stroke-divider"
          data-testid="agent-sandbox-enforced"
        >
          <ShieldCheck class="size-3 text-fg-success" />
          {{ t("settings.agents.sandbox.enforced", { backend: sandboxStatus.backend }) }}
        </UiBadge>
        <UiBadge
          v-else-if="sandboxStatus?.status === 'unavailable'"
          variant="danger"
          size="sm"
          class="gap-1"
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
      class="divide-y divide-stroke-divider border-t border-stroke-divider bg-surface-panel/60 pr-4 pl-10"
    >
      <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-2.5">
        <div class="min-w-40 flex-1">
          <p class="text-label font-medium text-fg-primary">
            {{ t("settings.agents.policy.permissions.label") }}
          </p>
          <p class="mt-0.5 text-caption-sm text-fg-secondary">
            {{ t("settings.agents.policy.permissions.description") }}
          </p>
        </div>
        <UiSelect
          :model-value="currentApprovalMode"
          :label="t('settings.agents.policy.permissions.label')"
          :options="approvalModeOptions"
          class="w-44 shrink-0"
          size="sm"
          @update:model-value="emit('updatePolicy', { approvalMode: $event as AgentApprovalMode })"
        />
      </div>

      <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-2.5">
        <div class="min-w-40 flex-1">
          <p class="text-label font-medium text-fg-primary">
            {{ t("settings.agents.policy.deliverables.label") }}
          </p>
          <p class="mt-0.5 text-caption-sm text-fg-secondary">
            {{ t("settings.agents.policy.deliverables.description") }}
          </p>
        </div>
        <div
          class="flex shrink-0 items-center gap-1.5"
          role="group"
          :aria-label="t('settings.agents.policy.deliverables.label')"
        >
          <button
            v-for="item in deliverableChoices"
            :key="item.value"
            type="button"
            role="checkbox"
            :aria-checked="declaredDeliverables.includes(item.value)"
            class="inline-flex h-7 items-center gap-1.5 rounded-control border px-2.5 text-caption font-medium transition-colors duration-120 ease-standard focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-stroke-focus"
            :class="
              declaredDeliverables.includes(item.value)
                ? 'border-stroke-accent bg-surface-accent-subtle text-fg-accent'
                : 'border-stroke-default bg-surface-raised text-fg-secondary hover:bg-surface-control-hover hover:text-fg-primary'
            "
            @click="toggleDeliverable(item.value)"
          >
            <component :is="item.icon" class="size-3.5 shrink-0" />
            <span>{{ item.label }}</span>
            <Check
              v-if="declaredDeliverables.includes(item.value)"
              class="size-3 shrink-0"
              :stroke-width="2.2"
            />
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
