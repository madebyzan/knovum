<script setup lang="ts">
import { Check, Film, Image as ImageIcon, ShieldAlert, ShieldCheck, Terminal } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { AgentApprovalMode } from "../../../../shared/contracts/generated/ai/AgentApprovalMode";
import type { ArtifactDeliverable } from "../../../../shared/contracts/generated/ai/ArtifactDeliverable";
import type { ExternalAgentDescriptor } from "../../../../shared/contracts/generated/ai/ExternalAgentDescriptor";
import type { ExternalAgentInstallation } from "../../../../shared/contracts/generated/ai/ExternalAgentInstallation";
import type { ExternalAgentSettings } from "../../../../shared/contracts/generated/ai/ExternalAgentSettings";
import UiBadge from "../../../../shared/ui/UiBadge.vue";
import UiSelect from "../../../../shared/ui/UiSelect.vue";
import UiSwitch from "../../../../shared/ui/UiSwitch.vue";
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
const logoFailed = ref(false);
watch(
  () => props.agent.logoUrl,
  () => {
    logoFailed.value = false;
  },
);

const SANDBOX_LABELS: Record<string, string> = {
  "macos-seatbelt": "macOS Seatbelt",
  "linux-bwrap": "Linux Sandbox",
  "windows-appcontainer": "Windows AppContainer",
};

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
const sandboxLabel = computed(() => {
  const backend = sandboxStatus.value?.status === "enforced" ? sandboxStatus.value.backend : undefined;
  return backend ? (SANDBOX_LABELS[backend] ?? backend) : "";
});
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
        <img
          v-if="agent.logoUrl && !logoFailed"
          :src="agent.logoUrl"
          alt=""
          class="size-4 shrink-0 object-contain"
          :class="agent.logoMonochrome && 'dark:invert'"
          @error="logoFailed = true"
        />
        <Terminal v-else class="size-4 shrink-0 text-fg-secondary" />
        <span class="truncate text-body-lg font-medium text-fg-primary">{{ agent.displayName }}</span>
        <UiBadge
          v-if="enabled && sandboxStatus?.status === 'enforced'"
          variant="neutral"
          size="sm"
          class="gap-1 border border-stroke-divider bg-surface-panel text-fg-secondary"
          :title="sandboxStatus.backend"
          data-testid="agent-sandbox-enforced"
        >
          <ShieldCheck class="size-3 text-fg-secondary" />
          {{ t("settings.agents.sandbox.enforced", { backend: sandboxLabel }) }}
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
      <div class="flex shrink-0 items-center gap-3">
        <AgentConnectionHelp v-if="needsSetup" :agent="agent" :label="t(statusMessageKey)" />
        <span
          v-else
          class="inline-flex items-center gap-1.5 text-caption"
          :class="checkFailed ? 'text-fg-danger' : 'text-fg-secondary'"
        >
          <span
            aria-hidden="true"
            class="size-1.5 shrink-0 rounded-full"
            :class="available ? 'bg-fg-success' : checkFailed ? 'bg-surface-danger' : 'bg-fg-tertiary'"
          />
          {{ t(statusMessageKey) }}
        </span>
        <UiSwitch
          :model-value="enabled"
          :disabled="!enabled && !available"
          :label="t(enabled ? 'settings.agents.disable' : 'settings.agents.enable')"
          @update:model-value="emit('toggle', $event)"
        />
      </div>
    </div>

    <div v-if="enabled" class="px-4 pb-3.5">
      <div
        class="divide-y divide-stroke-divider rounded-section-inner border border-stroke-divider bg-surface-panel"
      >
        <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-3.5 py-2.5">
          <div class="min-w-40 flex-1">
            <p class="text-caption font-medium text-fg-primary">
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

        <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-3.5 py-2.5">
          <div class="min-w-40 flex-1">
            <p class="text-caption font-medium text-fg-primary">
              {{ t("settings.agents.policy.deliverables.label") }}
            </p>
            <p class="mt-0.5 text-caption-sm text-fg-secondary">
              {{ t("settings.agents.policy.deliverables.description") }}
            </p>
          </div>
          <div
            class="flex shrink-0 items-center justify-end gap-1.5"
            role="group"
            :aria-label="t('settings.agents.policy.deliverables.label')"
          >
            <button
              v-for="item in deliverableChoices"
              :key="item.value"
              type="button"
              role="checkbox"
              :aria-checked="declaredDeliverables.includes(item.value)"
              class="rounded-pill inline-flex h-(--knovum-control-height-sm) items-center gap-1.5 border px-3 text-caption font-medium transition-colors duration-120 ease-standard focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-stroke-focus"
              :class="
                declaredDeliverables.includes(item.value)
                  ? 'border-stroke-accent bg-surface-accent-subtle text-fg-accent'
                  : 'border-stroke-default bg-surface-raised text-fg-secondary hover:bg-surface-control-hover hover:text-fg-primary'
              "
              @click="toggleDeliverable(item.value)"
            >
              <Check
                v-if="declaredDeliverables.includes(item.value)"
                class="size-3 shrink-0"
                aria-hidden="true"
              />
              <component v-else :is="item.icon" class="size-3.5 shrink-0" aria-hidden="true" />
              <span>{{ item.label }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
