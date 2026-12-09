<script setup lang="ts">
import { computed, nextTick, onScopeDispose, ref, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { GatewayAccessLevel } from "../../../../shared/contracts/generated/settings/GatewayAccessLevel";
import type { PendingOAuthAuthorization } from "../../../../shared/contracts/generated/settings/PendingOAuthAuthorization";
import UiBadge from "../../../../shared/ui/UiBadge.vue";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiDialog from "../../../../shared/ui/UiDialog.vue";
import type { GatewaySpaceOption } from "../local-gateway-operations";
import { validateClientName, validateSpaceScope } from "../local-gateway-validation";
import type { OAuthApprovePayload } from "../use-local-gateway-oauth";
import GatewayClientGrantFields from "./GatewayClientGrantFields.vue";

const props = defineProps<{
  request: PendingOAuthAuthorization | null;
  spaces: readonly GatewaySpaceOption[];
  busy: boolean;
}>();

const emit = defineEmits<{
  approve: [payload: OAuthApprovePayload];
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
let timerId: ReturnType<typeof setInterval> | null = null;

function stopTimer() {
  if (timerId !== null) {
    clearInterval(timerId);
    timerId = null;
  }
}

function updateCountdown(expiresAt: number) {
  const secs = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
  remainingSeconds.value = secs;
  if (secs === 0 && !decisionSubmitted.value) {
    decisionSubmitted.value = true;
    stopTimer();
    emit("expired");
  }
}

watch(
  () => props.request,
  async (next, prev) => {
    stopTimer();
    if (!next) {
      decisionSubmitted.value = true;
      return;
    }
    const isSameRequest = prev?.requestId === next.requestId;
    if (!isSameRequest) {
      decisionSubmitted.value = false;
      attempted.value = false;
      nameDraft.value = next.existingClientName ?? next.clientName;
      accessLevelDraft.value = next.suggestedAccessLevel;
      allowedSpaceIdsDraft.value = next.existingAllowedSpaceIds ? [...next.existingAllowedSpaceIds] : null;
    }
    updateCountdown(next.expiresAt);
    timerId = setInterval(() => updateCountdown(next.expiresAt), 1000);
    if (!isSameRequest) {
      await nextTick();
      grantFieldsRef.value?.focusName();
    }
  },
  { immediate: true },
);

onScopeDispose(stopTimer);

const isOpen = computed(() => props.request !== null);
const isReauth = computed(() => Boolean(props.request?.existingClientId));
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
  stopTimer();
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
  stopTimer();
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
    :title="isReauth ? t('settings.localGateway.oauth.reauthTitle') : t('settings.localGateway.oauth.title')"
    :description="t('settings.localGateway.oauth.description')"
    @update:open="handleOpenChange"
  >
    <div v-if="request" class="space-y-4" data-testid="gateway-oauth-consent-dialog">
      <div class="space-y-1 rounded-lg border border-stroke-divider bg-surface-muted/60 px-3 py-2.5">
        <div class="flex items-center justify-between gap-2">
          <div class="flex min-w-0 items-center gap-1.5">
            <span class="truncate text-label font-medium text-fg-primary">
              {{ request.clientName }}
            </span>
            <UiBadge variant="accent" size="sm">
              {{ t("settings.localGateway.oauth.protocolBadge") }}
            </UiBadge>
          </div>
          <div class="flex shrink-0 items-center gap-2 text-caption-sm text-fg-tertiary tabular-nums">
            <span v-if="request.pendingCount > 1" data-testid="gateway-oauth-queue-count">
              {{ t("settings.localGateway.oauth.queuePosition", { total: request.pendingCount }) }}
            </span>
            <span data-testid="gateway-oauth-countdown">
              {{ t("settings.localGateway.pairing.expiresIn", { time: formattedCountdown }) }}
            </span>
          </div>
        </div>
        <div
          data-testid="gateway-oauth-redirect-uri"
          class="truncate font-mono text-caption-sm text-fg-tertiary"
          :title="request.redirectUri"
        >
          {{ request.redirectUri }}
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
          name-test-id="gateway-oauth-name-input"
          :name-error-key="nameErrorKey ?? undefined"
          :scope-error-key="scopeErrorKey ?? undefined"
          @commit="submitApprove"
        />
      </fieldset>
    </div>

    <template #footer>
      <UiButton variant="ghost" data-testid="gateway-oauth-deny" :disabled="busy" @click="submitDeny">
        {{ t("settings.localGateway.oauth.denyAction") }}
      </UiButton>
      <UiButton variant="primary" data-testid="gateway-oauth-approve" :disabled="busy" @click="submitApprove">
        {{ t("settings.localGateway.oauth.approveAction") }}
      </UiButton>
    </template>
  </UiDialog>
</template>
