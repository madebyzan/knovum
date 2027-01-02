<script setup lang="ts">
import { ChevronDown, ChevronRight, Plus, X } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import CopyButton from "../../../foundation/desktop/CopyButton.vue";
import type { LocalGatewayStatus } from "../../../shared/contracts/generated/settings/LocalGatewayStatus";
import UiButton from "../../../shared/ui/UiButton.vue";
import UiInput from "../../../shared/ui/UiInput.vue";
import { validateExtensionId, validateGatewayPort } from "../local-gateway-validation";

const props = defineProps<{
  status: LocalGatewayStatus;
  busy: boolean;
}>();

const emit = defineEmits<{
  savePort: [port: number];
  addExtensionId: [extensionId: string];
  removeExtensionId: [extensionId: string];
}>();

const { t } = useI18n();
const expanded = ref(false);
const portDraft = ref(String(props.status.port));
const extensionDraft = ref("");
const extensionErrorKey = ref<string | undefined>();

watch(
  () => props.status.port,
  (nextPort) => {
    portDraft.value = String(nextPort);
  },
);

watch(
  () => props.status.allowedExtensionIds,
  (nextIds) => {
    const trimmed = extensionDraft.value.trim();
    if (trimmed && nextIds.some((entry) => entry.toLowerCase() === trimmed.toLowerCase())) {
      extensionDraft.value = "";
      extensionErrorKey.value = undefined;
    }
  },
);

watch(extensionDraft, () => {
  if (extensionErrorKey.value) extensionErrorKey.value = undefined;
});

const portValidation = computed(() => validateGatewayPort(portDraft.value));
const portErrorKey = computed(() => (portValidation.value.valid ? undefined : portValidation.value.errorKey));
const portDirty = computed(
  () => portValidation.value.valid && portValidation.value.port !== props.status.port,
);
const showPortAction = computed(() => portDirty.value || Boolean(portErrorKey.value));

const collapsedSummary = computed(() => {
  const parts = [t("settings.localGateway.service.portSummary", { port: props.status.port })];
  const extCount = props.status.allowedExtensionIds.length;
  if (extCount > 0) {
    parts.push(t("settings.localGateway.service.extensionAllowlistCount", { count: extCount }, extCount));
  }
  return parts.join(" · ");
});

function commitPort() {
  if (!portValidation.value.valid || !portDirty.value) return;
  emit("savePort", portValidation.value.port);
}

function submitExtensionId() {
  const verdict = validateExtensionId(extensionDraft.value, props.status.allowedExtensionIds);
  if (!verdict.valid) {
    extensionErrorKey.value = verdict.errorKey;
    return;
  }
  extensionErrorKey.value = undefined;
  emit("addExtensionId", verdict.id);
}
</script>

<template>
  <div>
    <button
      type="button"
      data-testid="gateway-advanced-toggle"
      :aria-expanded="expanded"
      class="flex min-h-11 w-full items-center justify-between gap-4 px-4 py-2.5 text-left transition-colors duration-100 hover:bg-surface-control-hover/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-stroke-focus"
      @click="expanded = !expanded"
    >
      <span class="text-caption font-medium text-fg-secondary">
        {{ t("settings.localGateway.service.advancedLabel") }}
      </span>
      <span class="flex shrink-0 items-center gap-1.5 text-caption text-fg-tertiary tabular-nums">
        <span>{{ collapsedSummary }}</span>
        <ChevronDown v-if="expanded" class="size-3.5" aria-hidden="true" />
        <ChevronRight v-else class="size-3.5" aria-hidden="true" />
      </span>
    </button>

    <div
      v-if="expanded"
      class="divide-y divide-stroke-divider border-t border-stroke-divider bg-surface-muted/40"
    >
      <div
        v-if="status.running && status.bridgeUrl"
        class="flex min-h-10 items-center justify-between gap-4 px-4 py-2"
      >
        <span class="shrink-0 text-caption text-fg-secondary">
          {{ t("settings.localGateway.service.bridgeEndpoint") }}
        </span>
        <div class="flex min-w-0 items-center gap-1.5">
          <code
            data-testid="gateway-bridge-url"
            class="truncate font-mono text-caption text-fg-primary select-all"
          >
            {{ status.bridgeUrl }}
          </code>
          <CopyButton :text="status.bridgeUrl" />
        </div>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3">
        <div class="min-w-40 flex-1">
          <div class="text-caption font-medium text-fg-primary">
            {{ t("settings.localGateway.service.portLabel") }}
          </div>
          <div class="mt-0.5 text-caption-sm text-fg-tertiary">
            {{ t("settings.localGateway.service.portDescription") }}
          </div>
        </div>
        <div class="flex flex-col items-end gap-1">
          <div class="flex items-center gap-2">
            <UiInput
              v-model="portDraft"
              size="sm"
              data-testid="gateway-port-input"
              class="w-24 text-right font-mono tabular-nums"
              :class="portErrorKey ? 'border-stroke-danger focus:border-stroke-danger' : ''"
              :aria-invalid="Boolean(portErrorKey)"
              :disabled="busy"
              :aria-label="t('settings.localGateway.service.portLabel')"
              @commit="commitPort"
            />
            <UiButton
              v-if="showPortAction"
              size="sm"
              variant="primary"
              data-testid="gateway-port-save"
              :disabled="busy || !portDirty"
              @click="commitPort"
            >
              {{ t("common.save") }}
            </UiButton>
          </div>
          <span
            v-if="portErrorKey"
            role="alert"
            data-testid="gateway-port-error"
            class="text-caption-sm text-fg-danger"
          >
            {{ t(portErrorKey) }}
          </span>
        </div>
      </div>

      <div class="space-y-2.5 px-4 py-3">
        <div>
          <div class="text-caption font-medium text-fg-primary">
            {{ t("settings.localGateway.service.extensionAllowlistLabel") }}
          </div>
          <div class="mt-0.5 text-caption-sm text-fg-tertiary">
            {{ t("settings.localGateway.service.extensionAllowlistDescription") }}
          </div>
        </div>

        <div class="flex items-center gap-2">
          <UiInput
            v-model="extensionDraft"
            size="sm"
            data-testid="gateway-extension-id-input"
            class="max-w-sm flex-1 font-mono"
            :class="extensionErrorKey ? 'border-stroke-danger focus:border-stroke-danger' : ''"
            :aria-invalid="Boolean(extensionErrorKey)"
            :disabled="busy"
            :placeholder="t('settings.localGateway.service.extensionAllowlistPlaceholder')"
            :aria-label="t('settings.localGateway.service.extensionAllowlistLabel')"
            @commit="submitExtensionId"
          />
          <UiButton
            size="sm"
            variant="secondary"
            data-testid="gateway-extension-id-add"
            :disabled="busy || !extensionDraft.trim()"
            @click="submitExtensionId"
          >
            <Plus class="size-3.5" />
            {{ t("settings.localGateway.service.extensionAllowlistAdd") }}
          </UiButton>
        </div>

        <p
          v-if="extensionErrorKey"
          role="alert"
          data-testid="gateway-extension-id-error"
          class="text-caption-sm text-fg-danger"
        >
          {{ t(extensionErrorKey) }}
        </p>

        <div v-if="status.allowedExtensionIds.length > 0" class="flex flex-wrap gap-1.5">
          <span
            v-for="extId in status.allowedExtensionIds"
            :key="extId"
            class="inline-flex h-6 items-center gap-1 rounded-md border border-stroke-default bg-surface-raised pr-1 pl-2 font-mono text-caption-sm text-fg-primary"
          >
            <span>{{ extId }}</span>
            <button
              type="button"
              class="inline-flex size-4 items-center justify-center rounded text-fg-tertiary transition-colors hover:bg-surface-control-hover hover:text-fg-primary disabled:opacity-40"
              :disabled="busy"
              :aria-label="t('settings.localGateway.service.extensionAllowlistRemove', { id: extId })"
              :title="t('settings.localGateway.service.extensionAllowlistRemove', { id: extId })"
              @click="emit('removeExtensionId', extId)"
            >
              <X class="size-3" />
            </button>
          </span>
        </div>
      </div>
    </div>
  </div>
</template>
