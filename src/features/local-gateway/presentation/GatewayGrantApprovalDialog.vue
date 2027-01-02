<script setup lang="ts">
import { useIntervalFn } from "@vueuse/core";
import { computed, nextTick, ref, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { GatewayAccessLevel } from "../../../shared/contracts/generated/settings/GatewayAccessLevel";
import UiBadge from "../../../shared/ui/UiBadge.vue";
import UiButton from "../../../shared/ui/UiButton.vue";
import UiDialog from "../../../shared/ui/UiDialog.vue";
import type { GatewaySpaceOption } from "../local-gateway-operations";
import { validateClientName, validateSpaceScope } from "../local-gateway-validation";
import type { GatewayGrantApprovePayload } from "../use-local-gateway-approvals";
import GatewayClientGrantFields from "./GatewayClientGrantFields.vue";

export interface GatewayGrantApprovalView {
  readonly requestId: string;
  readonly clientName: string;
  readonly initialName: string;
  readonly suggestedAccessLevel: GatewayAccessLevel;
  readonly initialAllowedSpaceIds: readonly string[] | null;
  readonly expiresAt: number;
  readonly title: string;
  readonly description: string;
  readonly badge: string;
  readonly sourceUri: string;
  readonly sourceUriTestId?: string;
  readonly queuePositionText?: string;
  readonly approveLabel: string;
  readonly denyLabel: string;
  readonly dialogTestId: string;
  readonly testIdPrefix: string;
}

const props = defineProps<{
  request: GatewayGrantApprovalView | null;
  spaces: readonly GatewaySpaceOption[];
  busy: boolean;
}>();

const emit = defineEmits<{
  approve: [payload: GatewayGrantApprovePayload];
  deny: [requestId: string];
  expired: [];
}>();

const { t } = useI18n();
const grantFieldsRef = useTemplateRef<InstanceType<typeof GatewayClientGrantFields>>("grantFields");

const nameDraft = ref("");
const accessLevelDraft = ref<GatewayAccessLevel>("capture");
const allowedSpaceIdsDraft = ref<string[] | null>(null);
const attempted = ref(false);
const remainingSeconds = ref(0);
const decisionSubmitted = ref(false);
const countdown = useIntervalFn(
  () => {
    if (props.request) updateCountdown(props.request.expiresAt);
  },
  1000,
  { immediate: false },
);

function updateCountdown(expiresAt: number) {
  const secs = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
  remainingSeconds.value = secs;
  if (secs === 0 && !decisionSubmitted.value) {
    decisionSubmitted.value = true;
    countdown.pause();
    emit("expired");
  }
}

watch(
  () => props.request,
  async (next, prev) => {
    countdown.pause();
    if (!next) {
      decisionSubmitted.value = true;
      return;
    }
    const isSameRequest = prev?.requestId === next.requestId;
    if (!isSameRequest) {
      decisionSubmitted.value = false;
      attempted.value = false;
      nameDraft.value = next.initialName;
      accessLevelDraft.value = next.suggestedAccessLevel;
      allowedSpaceIdsDraft.value = next.initialAllowedSpaceIds ? [...next.initialAllowedSpaceIds] : null;
    }
    updateCountdown(next.expiresAt);
    countdown.resume();
    if (!isSameRequest) {
      await nextTick();
      grantFieldsRef.value?.focusName();
    }
  },
  { immediate: true },
);

const isOpen = computed(() => props.request !== null);
const nameErrorKey = computed(() => validateClientName(nameDraft.value));
const scopeErrorKey = computed(() => validateSpaceScope(allowedSpaceIdsDraft.value));

const formattedCountdown = computed(() => {
  const mins = Math.floor(remainingSeconds.value / 60);
  const secs = remainingSeconds.value % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
});

function submitApprove() {
  if (!props.request || props.busy || decisionSubmitted.value) return;
  attempted.value = true;
  if (nameErrorKey.value) {
    grantFieldsRef.value?.focusName();
    return;
  }
  if (scopeErrorKey.value) return;
  decisionSubmitted.value = true;
  countdown.pause();
  emit("approve", {
    requestId: props.request.requestId,
    name: nameDraft.value.trim(),
    accessLevel: accessLevelDraft.value,
    allowedSpaceIds: allowedSpaceIdsDraft.value ? [...allowedSpaceIdsDraft.value] : null,
  });
}

function submitDeny() {
  if (!props.request || props.busy || decisionSubmitted.value) return;
  decisionSubmitted.value = true;
  countdown.pause();
  emit("deny", props.request.requestId);
}

function handleOpenChange(nextOpen: boolean) {
  if (!nextOpen && props.request && !decisionSubmitted.value) {
    submitDeny();
  }
}
</script>

<template>
  <UiDialog
    :open="isOpen"
    class="max-w-[460px]"
    :title="request?.title ?? ''"
    :description="request?.description ?? ''"
    @update:open="handleOpenChange"
  >
    <div v-if="request" class="space-y-4" :data-testid="request.dialogTestId">
      <div class="space-y-1 rounded-lg border border-stroke-divider bg-surface-muted/60 px-3 py-2.5">
        <div class="flex items-center justify-between gap-2">
          <div class="flex min-w-0 items-center gap-1.5">
            <span class="truncate text-label font-medium text-fg-primary">
              {{ request.clientName }}
            </span>
            <UiBadge variant="accent" size="sm">
              {{ request.badge }}
            </UiBadge>
          </div>
          <div class="flex shrink-0 items-center gap-2 text-caption-sm text-fg-tertiary tabular-nums">
            <span v-if="request.queuePositionText" :data-testid="`${request.testIdPrefix}-queue-count`">
              {{ request.queuePositionText }}
            </span>
            <span :data-testid="`${request.testIdPrefix}-countdown`">
              {{ t("settings.localGateway.pairing.expiresIn", { time: formattedCountdown }) }}
            </span>
          </div>
        </div>
        <div
          :data-testid="request.sourceUriTestId"
          class="truncate font-mono text-caption-sm text-fg-tertiary"
          :title="request.sourceUri"
        >
          {{ request.sourceUri }}
        </div>
      </div>

      <fieldset :disabled="busy" class="min-w-0 space-y-4 border-0 p-0">
        <GatewayClientGrantFields
          ref="grantFields"
          v-model:name="nameDraft"
          v-model:access-level="accessLevelDraft"
          v-model:allowed-space-ids="allowedSpaceIdsDraft"
          :spaces="spaces"
          :busy="busy"
          :attempted="attempted"
          name-label-key="settings.localGateway.clientDialog.nameLabel"
          :name-test-id="`${request.testIdPrefix}-name-input`"
          :name-error-key="nameErrorKey ?? undefined"
          :scope-error-key="scopeErrorKey ?? undefined"
          @commit="submitApprove"
        />
      </fieldset>
    </div>

    <template #footer>
      <UiButton
        variant="ghost"
        :data-testid="`${request?.testIdPrefix ?? 'gateway-grant'}-deny`"
        :disabled="busy"
        @click="submitDeny"
      >
        {{ request?.denyLabel ?? "" }}
      </UiButton>
      <UiButton
        variant="primary"
        :data-testid="`${request?.testIdPrefix ?? 'gateway-grant'}-approve`"
        :disabled="busy"
        @click="submitApprove"
      >
        {{ request?.approveLabel ?? "" }}
      </UiButton>
    </template>
  </UiDialog>
</template>
