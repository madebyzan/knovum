<script setup lang="ts">
import { AlertCircle, Check, Copy, RotateCcw } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import CopyButton from "../../../../foundation/desktop/CopyButton.vue";
import { useClipboardCopy } from "../../../../foundation/desktop/use-clipboard-copy";
import type { LocalGatewayStatus } from "../../../../shared/contracts/generated/settings/LocalGatewayStatus";
import type { UpdateGatewaySettingsRequest } from "../../../../shared/contracts/generated/settings/UpdateGatewaySettingsRequest";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiInput from "../../../../shared/ui/UiInput.vue";
import UiSettingsSection from "../../../../shared/ui/UiSettingsSection.vue";
import UiSwitch from "../../../../shared/ui/UiSwitch.vue";
import PreferenceField from "../../presentation/PreferenceField.vue";
import { buildMcpOAuthJsonConfig } from "../gateway-connection-guide";
import { validateGatewayPort } from "../local-gateway-validation";
import GatewayExtensionAllowlist from "./GatewayExtensionAllowlist.vue";

const props = defineProps<{
  status: LocalGatewayStatus;
  busy: boolean;
}>();

const emit = defineEmits<{
  save: [request: UpdateGatewaySettingsRequest];
}>();

const { t } = useI18n();
const { copied: oauthCopied, copy: copyOAuthConfig } = useClipboardCopy();
const portDraft = ref(String(props.status.port));

watch(
  () => props.status.port,
  (nextPort) => {
    portDraft.value = String(nextPort);
  },
);

const portValidation = computed(() => validateGatewayPort(portDraft.value));
const portErrorKey = computed(() => (portValidation.value.valid ? undefined : portValidation.value.errorKey));
const portDirty = computed(
  () => portValidation.value.valid && portValidation.value.port !== props.status.port,
);
const showPortAction = computed(() => portDirty.value || Boolean(portErrorKey.value));

const endpointRows = computed(() => {
  if (!props.status.running || !props.status.mcpUrl || !props.status.bridgeUrl) return [];
  return [
    {
      key: "mcp",
      testId: "gateway-mcp-url",
      label: t("settings.localGateway.service.mcpEndpoint"),
      url: props.status.mcpUrl,
    },
    {
      key: "bridge",
      testId: "gateway-bridge-url",
      label: t("settings.localGateway.service.bridgeEndpoint"),
      url: props.status.bridgeUrl,
    },
  ] as const;
});

function toggleEnabled(enabled: boolean) {
  emit("save", {
    enabled,
    port: props.status.port,
    allowedExtensionIds: props.status.allowedExtensionIds,
  });
}

function retryStart() {
  emit("save", {
    enabled: true,
    port: portValidation.value.valid ? portValidation.value.port : props.status.port,
    allowedExtensionIds: props.status.allowedExtensionIds,
  });
}

function savePort() {
  if (!portValidation.value.valid || !portDirty.value) return;
  emit("save", {
    enabled: props.status.enabled,
    port: portValidation.value.port,
    allowedExtensionIds: props.status.allowedExtensionIds,
  });
}

function addExtensionId(id: string) {
  emit("save", {
    enabled: props.status.enabled,
    port: props.status.port,
    allowedExtensionIds: [...props.status.allowedExtensionIds, id],
  });
}

function removeExtensionId(target: string) {
  emit("save", {
    enabled: props.status.enabled,
    port: props.status.port,
    allowedExtensionIds: props.status.allowedExtensionIds.filter((entry) => entry !== target),
  });
}
</script>

<template>
  <UiSettingsSection id="settings-local-gateway-service" tabindex="-1">
    <PreferenceField
      :label="t('settings.localGateway.service.enableLabel')"
      :description="t('settings.localGateway.service.enableDescription')"
    >
      <UiSwitch
        data-testid="gateway-enable-switch"
        :model-value="status.enabled"
        :disabled="busy"
        :label="t('settings.localGateway.service.enableLabel')"
        @update:model-value="toggleEnabled"
      />
    </PreferenceField>

    <div
      v-if="status.lastError"
      role="alert"
      data-testid="gateway-bind-error"
      class="flex items-center justify-between gap-3 border-b border-stroke-divider bg-surface-danger-subtle px-4 py-2.5 text-caption text-fg-danger"
    >
      <div class="flex min-w-0 flex-1 items-start gap-2">
        <AlertCircle class="mt-0.5 size-3.5 shrink-0" />
        <span class="min-w-0 flex-1 break-all">{{ status.lastError }}</span>
      </div>
      <UiButton
        size="sm"
        variant="secondary"
        data-testid="gateway-bind-retry"
        :disabled="busy"
        @click="retryStart"
      >
        <RotateCcw class="size-3.5" />
        {{ t("common.retry") }}
      </UiButton>
    </div>

    <div
      v-if="endpointRows.length > 0"
      class="divide-y divide-stroke-divider border-b border-stroke-divider bg-surface-muted/60"
    >
      <div
        v-for="endpoint in endpointRows"
        :key="endpoint.key"
        class="flex min-h-10 items-center justify-between gap-4 px-4 py-2"
      >
        <span class="shrink-0 text-caption text-fg-secondary">{{ endpoint.label }}</span>
        <div class="flex min-w-0 items-center gap-1.5">
          <code
            :data-testid="endpoint.testId"
            class="truncate font-mono text-caption text-fg-primary select-all"
          >
            {{ endpoint.url }}
          </code>
          <CopyButton :text="endpoint.url" />
        </div>
      </div>
      <div v-if="status.mcpUrl" class="flex items-center justify-between gap-4 px-4 py-2">
        <span class="min-w-0 text-caption-sm text-fg-tertiary">
          {{ t("settings.localGateway.service.oauthSignInHint") }}
        </span>
        <UiButton
          size="sm"
          variant="ghost"
          data-testid="gateway-copy-oauth-config"
          class="shrink-0"
          @click="copyOAuthConfig(buildMcpOAuthJsonConfig(status.mcpUrl))"
        >
          <Check v-if="oauthCopied" class="size-3.5 text-fg-accent" />
          <Copy v-else class="size-3.5" />
          {{ oauthCopied ? t("common.copied") : t("settings.localGateway.service.copyOAuthConfig") }}
        </UiButton>
      </div>
    </div>

    <PreferenceField
      :label="t('settings.localGateway.service.portLabel')"
      :description="t('settings.localGateway.service.portDescription')"
    >
      <div class="flex flex-col items-end gap-1">
        <div class="flex items-center gap-2">
          <UiInput
            v-model="portDraft"
            data-testid="gateway-port-input"
            class="w-24 text-right font-mono tabular-nums"
            :class="portErrorKey ? 'border-stroke-danger focus:border-stroke-danger' : ''"
            :aria-invalid="Boolean(portErrorKey)"
            :disabled="busy"
            :aria-label="t('settings.localGateway.service.portLabel')"
            @commit="savePort"
          />
          <UiButton
            v-if="showPortAction"
            size="sm"
            variant="primary"
            data-testid="gateway-port-save"
            :disabled="busy || !portDirty"
            @click="savePort"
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
    </PreferenceField>

    <GatewayExtensionAllowlist
      :extension-ids="status.allowedExtensionIds"
      :busy="busy"
      @add="addExtensionId"
      @remove="removeExtensionId"
    />
  </UiSettingsSection>
</template>
