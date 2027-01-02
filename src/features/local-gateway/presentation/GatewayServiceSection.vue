<script setup lang="ts">
import { Check, CircleAlert, Copy, RotateCcw } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import CopyButton from "../../../foundation/desktop/CopyButton.vue";
import { useClipboardCopy } from "../../../foundation/desktop/use-clipboard-copy";
import type { LocalGatewayStatus } from "../../../shared/contracts/generated/settings/LocalGatewayStatus";
import type { UpdateGatewaySettingsRequest } from "../../../shared/contracts/generated/settings/UpdateGatewaySettingsRequest";
import UiButton from "../../../shared/ui/UiButton.vue";
import UiSettingsSection from "../../../shared/ui/UiSettingsSection.vue";
import UiSwitch from "../../../shared/ui/UiSwitch.vue";
import { buildMcpOAuthJsonConfig } from "../gateway-connection-guide";
import GatewayAdvancedSettings from "./GatewayAdvancedSettings.vue";
import GatewaySettingField from "./GatewaySettingField.vue";

const props = defineProps<{
  status: LocalGatewayStatus;
  busy: boolean;
}>();

const emit = defineEmits<{
  save: [request: UpdateGatewaySettingsRequest];
}>();

const { t } = useI18n();
const { copied: oauthCopied, copy: copyOAuthConfig } = useClipboardCopy();

function emitSettings(patch: Partial<UpdateGatewaySettingsRequest>) {
  emit("save", {
    enabled: patch.enabled ?? props.status.enabled,
    port: patch.port ?? props.status.port,
    allowedExtensionIds: patch.allowedExtensionIds ?? props.status.allowedExtensionIds,
  });
}

function addExtensionId(id: string) {
  emitSettings({ allowedExtensionIds: [...props.status.allowedExtensionIds, id] });
}

function removeExtensionId(target: string) {
  emitSettings({
    allowedExtensionIds: props.status.allowedExtensionIds.filter((entry) => entry !== target),
  });
}
</script>

<template>
  <UiSettingsSection id="settings-local-gateway-service" tabindex="-1">
    <GatewaySettingField
      :label="t('settings.localGateway.service.enableLabel')"
      :description="t('settings.localGateway.service.enableDescription')"
    >
      <UiSwitch
        data-testid="gateway-enable-switch"
        :model-value="status.enabled"
        :disabled="busy"
        :label="t('settings.localGateway.service.enableLabel')"
        @update:model-value="(enabled) => emitSettings({ enabled })"
      />
    </GatewaySettingField>

    <div
      v-if="status.lastError"
      role="alert"
      data-testid="gateway-bind-error"
      class="flex items-center justify-between gap-3 border-b border-stroke-divider bg-surface-danger-subtle px-4 py-2.5 text-caption text-fg-danger"
    >
      <div class="flex min-w-0 flex-1 items-start gap-2">
        <CircleAlert class="mt-0.5 size-3.5 shrink-0" />
        <span class="min-w-0 flex-1 break-all">{{ status.lastError }}</span>
      </div>
      <UiButton
        size="sm"
        variant="secondary"
        data-testid="gateway-bind-retry"
        :disabled="busy"
        @click="emitSettings({ enabled: true })"
      >
        <RotateCcw class="size-3.5" />
        {{ t("common.retry") }}
      </UiButton>
    </div>

    <div
      v-if="status.running && status.mcpUrl"
      class="flex min-h-11 flex-wrap items-center justify-between gap-3 border-b border-stroke-divider px-4 py-2.5"
    >
      <span class="shrink-0 text-caption font-medium text-fg-secondary">
        {{ t("settings.localGateway.service.mcpEndpoint") }}
      </span>
      <div class="flex min-w-0 items-center gap-1.5">
        <code
          data-testid="gateway-mcp-url"
          class="truncate font-mono text-caption text-fg-primary select-all"
        >
          {{ status.mcpUrl }}
        </code>
        <CopyButton :text="status.mcpUrl" />
        <UiButton
          size="sm"
          variant="secondary"
          data-testid="gateway-copy-oauth-config"
          class="ml-1 shrink-0"
          @click="copyOAuthConfig(buildMcpOAuthJsonConfig(status.mcpUrl))"
        >
          <Check v-if="oauthCopied" class="size-3.5 text-fg-accent" />
          <Copy v-else class="size-3.5" />
          {{ oauthCopied ? t("common.copied") : t("settings.localGateway.service.copyOAuthAction") }}
        </UiButton>
      </div>
    </div>

    <GatewayAdvancedSettings
      :status="status"
      :busy="busy"
      @save-port="(port) => emitSettings({ port })"
      @add-extension-id="addExtensionId"
      @remove-extension-id="removeExtensionId"
    />
  </UiSettingsSection>
</template>
