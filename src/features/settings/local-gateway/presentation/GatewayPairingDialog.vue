<script setup lang="ts">
import { AlertCircle, CheckCircle2, Clock, RefreshCw } from "@lucide/vue";
import { useId } from "reka-ui";
import { computed, onUnmounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { CreatePairingChallengeRequest } from "../../../../shared/contracts/generated/settings/CreatePairingChallengeRequest";
import type { GatewayAccessLevel } from "../../../../shared/contracts/generated/settings/GatewayAccessLevel";
import type { PairingChallenge } from "../../../../shared/contracts/generated/settings/PairingChallenge";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiCopyButton from "../../../../shared/ui/UiCopyButton.vue";
import UiDialog from "../../../../shared/ui/UiDialog.vue";
import UiInput from "../../../../shared/ui/UiInput.vue";
import UiSelect from "../../../../shared/ui/UiSelect.vue";
import {
  buildGatewayAccessLevelOptions,
  GATEWAY_ACCESS_LEVEL_DESCRIPTION_KEYS,
} from "../local-gateway-labels";
import type { GatewaySpaceOption } from "../local-gateway-operations";
import { MAX_CLIENT_NAME_LENGTH, validateClientName, validateSpaceScope } from "../local-gateway-validation";
import SpaceScopePicker from "./SpaceScopePicker.vue";

const open = defineModel<boolean>("open", { required: true });

const props = defineProps<{
  challenge: PairingChallenge | null;
  pairedClientName: string | null;
  spaces: readonly GatewaySpaceOption[];
  bridgeUrl: string;
  gatewayRunning: boolean;
  busy: boolean;
}>();

const emit = defineEmits<{
  generate: [request: CreatePairingChallengeRequest];
  cancelChallenge: [];
  expired: [];
  enableGateway: [];
}>();

const { t } = useI18n();
const labelInputId = useId();
const accessSelectId = useId();

const labelDraft = ref("");
const accessLevelDraft = ref<GatewayAccessLevel>("capture");
const allowedSpaceIdsDraft = ref<string[] | null>(null);
const attempted = ref(false);
const expiredNotice = ref(false);
const nowMs = ref(Date.now());
let timerId: ReturnType<typeof setInterval> | undefined;

watch(
  () => open.value,
  (isOpen) => {
    if (isOpen) {
      nowMs.value = Date.now();
      attempted.value = false;
      expiredNotice.value = false;
      labelDraft.value = t("settings.localGateway.pairing.defaultLabel");
      accessLevelDraft.value = "capture";
      allowedSpaceIdsDraft.value = null;
      timerId ??= setInterval(() => {
        nowMs.value = Date.now();
      }, 1000);
    } else if (timerId !== undefined) {
      clearInterval(timerId);
      timerId = undefined;
    }
  },
  { immediate: true },
);

onUnmounted(() => {
  if (timerId !== undefined) clearInterval(timerId);
});

const remainingSeconds = computed(() => {
  if (!props.challenge) return 0;
  return Math.max(0, Math.ceil((props.challenge.expiresAt - nowMs.value) / 1000));
});

watch(remainingSeconds, (remaining, previous) => {
  if (open.value && props.challenge && previous > 0 && remaining === 0) {
    expiredNotice.value = true;
    emit("expired");
  }
});

watch(
  () => props.challenge,
  (next) => {
    if (next) expiredNotice.value = false;
  },
);

const activeChallenge = computed(() =>
  props.challenge && remainingSeconds.value > 0 ? props.challenge : null,
);

const countdownText = computed(() => {
  const mins = Math.floor(remainingSeconds.value / 60);
  const secs = remainingSeconds.value % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
});

const accessLevelOptions = computed(() => buildGatewayAccessLevelOptions(t));
const labelErrorKey = computed(() => validateClientName(labelDraft.value));
const scopeErrorKey = computed(() => validateSpaceScope(allowedSpaceIdsDraft.value));

function generate() {
  attempted.value = true;
  if (!props.gatewayRunning || labelErrorKey.value || scopeErrorKey.value) return;
  expiredNotice.value = false;
  emit("generate", {
    label: labelDraft.value.trim(),
    accessLevel: accessLevelDraft.value,
    allowedSpaceIds: allowedSpaceIdsDraft.value ? [...allowedSpaceIdsDraft.value] : null,
  });
}
</script>

<template>
  <UiDialog
    v-model:open="open"
    class="max-w-[460px]"
    :title="t('settings.localGateway.pairing.title')"
    :description="t('settings.localGateway.pairing.description')"
  >
    <div
      v-if="pairedClientName"
      data-testid="gateway-pairing-success"
      class="flex flex-col items-center rounded-xl border border-stroke-default bg-surface-success-subtle px-5 py-7 text-center"
    >
      <CheckCircle2 class="size-6 text-fg-success" />
      <div class="mt-2.5 text-label font-semibold text-fg-primary">
        {{ t("settings.localGateway.pairing.pairedTitle") }}
      </div>
      <p class="mt-1 max-w-sm text-caption text-fg-secondary">
        {{ t("settings.localGateway.pairing.pairedDescription", { name: pairedClientName }) }}
      </p>
    </div>

    <div
      v-else-if="!gatewayRunning"
      data-testid="gateway-pairing-stopped"
      class="flex flex-col items-center rounded-xl border border-stroke-default bg-surface-muted/60 px-5 py-7 text-center"
    >
      <AlertCircle class="size-5 text-fg-secondary" />
      <p class="mt-2.5 max-w-sm text-body text-fg-primary">
        {{ t("settings.localGateway.pairing.requireRunningHint") }}
      </p>
      <UiButton class="mt-4" size="sm" variant="primary" :disabled="busy" @click="emit('enableGateway')">
        {{ t("settings.localGateway.service.enableLabel") }}
      </UiButton>
    </div>

    <div v-else-if="activeChallenge" class="space-y-3" data-testid="gateway-pairing-code-panel">
      <div
        class="flex flex-col items-center rounded-xl border border-stroke-default bg-surface-muted/70 px-5 py-6 text-center"
      >
        <div class="text-caption text-fg-secondary">
          {{ t("settings.localGateway.pairing.codeLabel") }}
        </div>
        <div class="mt-2 flex items-center gap-2">
          <span
            data-testid="gateway-pairing-code"
            class="font-mono text-2xl font-semibold tracking-[0.18em] text-fg-primary tabular-nums select-all"
          >
            {{ activeChallenge.code }}
          </span>
          <UiCopyButton :text="activeChallenge.code" />
        </div>
        <div
          class="mt-3 inline-flex items-center gap-1.5 rounded-full bg-surface-control px-2.5 py-0.5 text-caption-sm text-fg-secondary tabular-nums"
        >
          <Clock class="size-3" />
          <span>{{ t("settings.localGateway.pairing.expiresIn", { time: countdownText }) }}</span>
        </div>
      </div>

      <p class="text-caption leading-relaxed text-fg-secondary">
        {{ t("settings.localGateway.pairing.instructions", { url: bridgeUrl }) }}
      </p>
    </div>

    <fieldset v-else :disabled="busy" class="min-w-0 space-y-4 border-0 p-0">
      <div
        v-if="expiredNotice"
        role="status"
        data-testid="gateway-pairing-expired"
        class="flex items-center gap-2 rounded-lg border border-stroke-default bg-surface-muted/70 px-3 py-2 text-caption text-fg-secondary"
      >
        <RefreshCw class="size-3.5 shrink-0" />
        <span>{{ t("settings.localGateway.pairing.expiredNotice") }}</span>
      </div>

      <div class="space-y-1.5">
        <label :for="labelInputId" class="block text-caption font-medium text-fg-secondary">
          {{ t("settings.localGateway.pairing.labelField") }}
        </label>
        <UiInput
          :id="labelInputId"
          v-model="labelDraft"
          data-testid="gateway-pairing-label-input"
          :maxlength="MAX_CLIENT_NAME_LENGTH"
          :class="attempted && labelErrorKey ? 'border-stroke-danger focus:border-stroke-danger' : ''"
          :aria-invalid="Boolean(attempted && labelErrorKey)"
          :placeholder="t('settings.localGateway.pairing.defaultLabel')"
          @commit="generate"
        />
        <p v-if="attempted && labelErrorKey" role="alert" class="text-caption-sm text-fg-danger">
          {{ t(labelErrorKey) }}
        </p>
      </div>

      <div class="space-y-1.5">
        <label :for="accessSelectId" class="block text-caption font-medium text-fg-secondary">
          {{ t("settings.localGateway.clientDialog.accessLevelLabel") }}
        </label>
        <UiSelect
          :id="accessSelectId"
          v-model="accessLevelDraft"
          :label="t('settings.localGateway.clientDialog.accessLevelLabel')"
          :options="accessLevelOptions"
          :disabled="busy"
        />
        <p class="text-caption-sm text-fg-tertiary">
          {{ t(GATEWAY_ACCESS_LEVEL_DESCRIPTION_KEYS[accessLevelDraft]) }}
        </p>
      </div>

      <div class="space-y-1.5">
        <span class="block text-caption font-medium text-fg-secondary">
          {{ t("settings.localGateway.scope.label") }}
        </span>
        <SpaceScopePicker
          v-model="allowedSpaceIdsDraft"
          :spaces="spaces"
          :disabled="busy"
          :error-message="attempted && scopeErrorKey ? t(scopeErrorKey) : undefined"
        />
      </div>
    </fieldset>

    <template #footer>
      <UiButton
        v-if="!pairedClientName && gatewayRunning && activeChallenge"
        variant="ghost"
        :disabled="busy"
        @click="emit('cancelChallenge')"
      >
        {{ t("settings.localGateway.pairing.cancelCode") }}
      </UiButton>
      <UiButton
        v-if="!pairedClientName && gatewayRunning && !activeChallenge"
        variant="ghost"
        :disabled="busy"
        @click="open = false"
      >
        {{ t("common.cancel") }}
      </UiButton>
      <UiButton
        v-if="!pairedClientName && gatewayRunning && !activeChallenge"
        variant="primary"
        data-testid="gateway-pairing-generate"
        :disabled="busy"
        @click="generate"
      >
        {{ t("settings.localGateway.pairing.generateSubmit") }}
      </UiButton>
      <UiButton v-else variant="primary" @click="open = false">
        {{ t("common.done") }}
      </UiButton>
    </template>
  </UiDialog>
</template>
