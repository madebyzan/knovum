<script setup lang="ts">
import { ShieldAlert } from "@lucide/vue";
import { computed, onMounted, onUnmounted, ref, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import { invokeCommand } from "../foundation/ipc/invoke-command";
import { listenEvent } from "../foundation/ipc/listen-event";
import type { AgentApprovalDecision } from "../shared/contracts/generated/ai/AgentApprovalDecision";
import type { AgentApprovalRequest } from "../shared/contracts/generated/ai/AgentApprovalRequest";
import { tauriEvents } from "../shared/contracts/generated/core/tauri-events";
import UiBadge from "../shared/ui/UiBadge.vue";
import UiButton from "../shared/ui/UiButton.vue";
import UiDialog from "../shared/ui/UiDialog.vue";

const { t } = useI18n();
const queue = ref<AgentApprovalRequest[]>([]);
const responding = shallowRef(false);
let disposed = false;
const unlisteners: (() => void)[] = [];

const activeRequest = computed(() => queue.value[0]);
const dialogOpen = computed({
  get: () => Boolean(activeRequest.value),
  set: (next: boolean) => {
    if (!next && activeRequest.value && !responding.value) {
      void decide("reject_once");
    }
  },
});

function dismiss(requestId: string) {
  queue.value = queue.value.filter((item) => item.requestId !== requestId);
}

async function decide(decision: AgentApprovalDecision) {
  const current = activeRequest.value;
  if (!current || responding.value) return;
  responding.value = true;
  try {
    await invokeCommand("plugin:ai|respond_agent_approval", {
      requestId: current.requestId,
      decision,
    });
  } catch {
    // Request may have already timed out on the Rust side; dismiss cleanly.
  } finally {
    dismiss(current.requestId);
    responding.value = false;
  }
}

onMounted(async () => {
  const stopRequested = await listenEvent(tauriEvents.agentApprovalRequested, (payload) => {
    if (queue.value.some((item) => item.requestId === payload.requestId)) return;
    queue.value = [...queue.value, payload];
  });
  if (disposed) {
    stopRequested();
    return;
  }
  unlisteners.push(stopRequested);

  const stopResolved = await listenEvent(tauriEvents.agentApprovalResolved, (requestId) => {
    dismiss(requestId);
  });
  if (disposed) {
    stopResolved();
    return;
  }
  unlisteners.push(stopResolved);
});

onUnmounted(() => {
  disposed = true;
  for (const stop of unlisteners.splice(0)) {
    stop();
  }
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
      <div class="flex items-center gap-2">
        <ShieldAlert class="size-4 shrink-0 text-fg-warning" />
        <span class="font-medium text-fg-primary">{{ activeRequest.title }}</span>
        <UiBadge size="sm" variant="neutral">{{ activeRequest.toolKind }}</UiBadge>
      </div>
      <div
        v-if="activeRequest.paths.length"
        class="rounded-md border border-stroke-divider bg-surface-panel p-2.5 font-mono text-caption-sm text-fg-secondary"
      >
        <p v-for="path in activeRequest.paths" :key="path" class="truncate" :title="path">{{ path }}</p>
      </div>
    </div>
    <template #footer>
      <UiButton variant="ghost" :disabled="responding" @click="decide('reject_once')">
        {{ t("settings.agents.approvalPrompt.reject") }}
      </UiButton>
      <UiButton variant="primary" :disabled="responding" @click="decide('allow_once')">
        {{ t("settings.agents.approvalPrompt.allowOnce") }}
      </UiButton>
    </template>
  </UiDialog>
</template>
