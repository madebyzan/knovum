<script setup lang="ts">
import { CircleAlert, ShieldAlert } from "@lucide/vue";
import { computed, onMounted, onUnmounted, ref, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import { respondAgentApproval, subscribeAgentApprovals } from "../foundation/ai/agent-approvals";
import { getErrorMessage } from "../foundation/errors/error-format";
import type { AgentApprovalDecision } from "../shared/contracts/generated/ai/AgentApprovalDecision";
import type { AgentApprovalMode } from "../shared/contracts/generated/ai/AgentApprovalMode";
import type { AgentApprovalRequest } from "../shared/contracts/generated/ai/AgentApprovalRequest";
import UiBadge from "../shared/ui/UiBadge.vue";
import UiButton from "../shared/ui/UiButton.vue";
import UiDialog from "../shared/ui/UiDialog.vue";

const APPROVAL_MODE_META: Record<
  AgentApprovalMode,
  {
    readonly labelKey: string;
    readonly descKey: string;
    readonly variant: "neutral" | "accent" | "danger";
  }
> = {
  read_only: {
    labelKey: "settings.agents.policy.permissions.readOnly",
    descKey: "settings.agents.policy.permissions.readOnlyDesc",
    variant: "neutral",
  },
  workspace_auto: {
    labelKey: "settings.agents.policy.permissions.workspaceAuto",
    descKey: "settings.agents.policy.permissions.workspaceAutoDesc",
    variant: "accent",
  },
  full_access: {
    labelKey: "settings.agents.policy.permissions.fullAccess",
    descKey: "settings.agents.policy.permissions.fullAccessDesc",
    variant: "danger",
  },
};

const { t } = useI18n();
const queue = ref<AgentApprovalRequest[]>([]);
const responding = shallowRef(false);
const responseError = shallowRef<string>();
let disposed = false;
let stopListening: (() => void) | undefined;

const activeRequest = computed(() => queue.value[0]);
const activeModeMeta = computed(() =>
  activeRequest.value ? APPROVAL_MODE_META[activeRequest.value.approvalMode] : undefined,
);
const dialogOpen = computed({
  get: () => Boolean(activeRequest.value),
  set: (next: boolean) => {
    if (!next && activeRequest.value && !responding.value) {
      if (responseError.value) {
        dismiss(activeRequest.value.requestId);
      } else {
        void decide("reject_once");
      }
    }
  },
});

function dismiss(requestId: string) {
  const wasActive = activeRequest.value?.requestId === requestId;
  queue.value = queue.value.filter((item) => item.requestId !== requestId);
  if (wasActive) responseError.value = undefined;
}

async function decide(decision: AgentApprovalDecision) {
  const current = activeRequest.value;
  if (!current || responding.value) return;
  responding.value = true;
  responseError.value = undefined;
  try {
    await respondAgentApproval(current.requestId, decision);
    dismiss(current.requestId);
  } catch (error) {
    responseError.value = getErrorMessage(error);
  } finally {
    responding.value = false;
  }
}

onMounted(async () => {
  try {
    const stop = await subscribeAgentApprovals({
      onRequested: (payload) => {
        if (queue.value.some((item) => item.requestId === payload.requestId)) return;
        queue.value = [...queue.value, payload];
      },
      onResolved: (requestId) => {
        dismiss(requestId);
      },
    });
    if (disposed) {
      stop();
      return;
    }
    stopListening = stop;
  } catch (error) {
    responseError.value = getErrorMessage(error);
  }
});

onUnmounted(() => {
  disposed = true;
  stopListening?.();
  stopListening = undefined;
});
</script>

<template>
  <UiDialog
    v-if="activeRequest"
    v-model:open="dialogOpen"
    :title="t('settings.agents.approvalPrompt.title', { agent: activeRequest.agentLabel })"
    :description="t('settings.agents.approvalPrompt.description')"
  >
    <div class="space-y-3 text-caption">
      <div class="flex flex-wrap items-center gap-2">
        <ShieldAlert class="size-4 shrink-0 text-fg-warning" />
        <span class="min-w-0 flex-1 font-medium text-fg-primary">{{ activeRequest.title }}</span>
        <UiBadge size="sm" variant="neutral">{{ activeRequest.toolKind }}</UiBadge>
        <UiBadge v-if="queue.length > 1" size="sm" variant="accent" data-testid="approval-queue-count">
          {{ t("settings.agents.approvalPrompt.queueCount", { current: 1, total: queue.length }) }}
        </UiBadge>
      </div>

      <div
        v-if="activeModeMeta"
        data-testid="approval-mode-context"
        class="flex flex-wrap items-center gap-2 rounded-md border border-stroke-divider bg-surface-panel px-2.5 py-2"
      >
        <UiBadge size="sm" :variant="activeModeMeta.variant">
          {{ t(activeModeMeta.labelKey) }}
        </UiBadge>
        <span class="min-w-0 flex-1 text-caption-sm text-fg-secondary">
          {{ t(activeModeMeta.descKey) }}
        </span>
      </div>

      <div
        v-if="activeRequest.paths.length"
        class="rounded-md border border-stroke-divider bg-surface-panel p-2.5 font-mono text-caption-sm text-fg-secondary"
      >
        <p v-for="path in activeRequest.paths" :key="path" class="truncate" :title="path">{{ path }}</p>
      </div>

      <div
        v-if="responseError"
        data-testid="approval-response-error"
        role="alert"
        class="flex items-start gap-2 rounded-md border border-stroke-danger/30 bg-surface-danger-subtle px-2.5 py-2 text-caption text-fg-danger"
      >
        <CircleAlert class="mt-0.5 size-3.5 shrink-0" />
        <span class="min-w-0 flex-1 break-words">{{ responseError }}</span>
      </div>
    </div>

    <template #footer>
      <UiButton
        v-if="responseError"
        variant="ghost"
        :disabled="responding"
        data-testid="approval-dismiss"
        @click="dismiss(activeRequest.requestId)"
      >
        {{ t("common.close") }}
      </UiButton>
      <UiButton
        variant="ghost"
        :disabled="responding"
        data-testid="approval-reject"
        @click="decide('reject_once')"
      >
        {{ t("settings.agents.approvalPrompt.reject") }}
      </UiButton>
      <UiButton
        variant="primary"
        :disabled="responding"
        data-testid="approval-allow-once"
        @click="decide('allow_once')"
      >
        {{ t("settings.agents.approvalPrompt.allowOnce") }}
      </UiButton>
    </template>
  </UiDialog>
</template>
