<script setup lang="ts">
import { Info } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import CopyButton from "../../../../foundation/desktop/CopyButton.vue";
import type { IssuedGatewayClient } from "../../../../shared/contracts/generated/settings/IssuedGatewayClient";
import GatewayClientSnippets from "./GatewayClientSnippets.vue";

defineProps<{
  issued: IssuedGatewayClient;
  mcpUrl: string;
  bridgeUrl: string;
  gatewayRunning: boolean;
}>();

const { t } = useI18n();
</script>

<template>
  <div class="space-y-4" data-testid="gateway-token-reveal">
    <div
      class="flex items-start gap-2.5 rounded-lg border border-stroke-warning/30 bg-surface-warning-subtle px-3 py-2.5 text-caption text-fg-secondary"
    >
      <Info class="mt-0.5 size-3.5 shrink-0 text-fg-warning" />
      <span>{{ t("settings.localGateway.tokenReveal.onceWarning") }}</span>
    </div>

    <div class="space-y-1.5">
      <div class="text-caption font-medium text-fg-secondary">
        {{ t("settings.localGateway.tokenReveal.tokenLabel") }}
      </div>
      <div
        class="flex items-center justify-between gap-2 rounded-lg border border-stroke-default bg-surface-muted/70 py-1.5 pr-1.5 pl-3"
      >
        <code
          data-testid="gateway-issued-token"
          class="min-w-0 flex-1 overflow-x-auto font-mono text-caption text-fg-primary select-all"
        >
          {{ issued.token }}
        </code>
        <CopyButton :text="issued.token" />
      </div>
    </div>

    <GatewayClientSnippets
      :surface="issued.client.surface"
      :token="issued.token"
      :mcp-url="mcpUrl"
      :bridge-url="bridgeUrl"
      :gateway-running="gatewayRunning"
    />
  </div>
</template>
