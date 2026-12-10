<script setup lang="ts">
import { AlertCircle } from "@lucide/vue";
import { TabsRoot } from "reka-ui";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import type { GatewayClientAuthMethod } from "../../../../shared/contracts/generated/settings/GatewayClientAuthMethod";
import type { GatewayClientSurface } from "../../../../shared/contracts/generated/settings/GatewayClientSurface";
import UiCopyButton from "../../../../shared/ui/UiCopyButton.vue";
import UiSegmentedTabs from "../../../../shared/ui/UiSegmentedTabs.vue";
import {
  buildConnectionParameters,
  buildLocalBridgeEndpoints,
  buildLocalBridgeProbeCommand,
  buildMcpJsonConfig,
  buildMcpOAuthJsonConfig,
} from "../gateway-connection-guide";
import GatewayBridgeApiReference from "./GatewayBridgeApiReference.vue";

const props = withDefaults(
  defineProps<{
    surface: GatewayClientSurface;
    authMethod?: GatewayClientAuthMethod | undefined;
    token: string;
    mcpUrl: string;
    bridgeUrl: string;
    gatewayRunning: boolean;
  }>(),
  {
    authMethod: "static_token",
  },
);

const { t } = useI18n();
const activeMcpTab = ref<"mcpJson" | "parameters">("mcpJson");
const activeBridgeTab = ref<"parameters" | "endpoints">("parameters");

const isMcp = computed(() => props.surface === "external_mcp");

const mcpTabs = computed(() => [
  { value: "mcpJson", label: t("settings.localGateway.snippets.mcpJsonTab") },
  { value: "parameters", label: t("settings.localGateway.snippets.parametersTab") },
]);

const bridgeTabs = computed(() => [
  {
    value: "parameters",
    label: t("settings.localGateway.snippets.parametersTab"),
    testId: "gateway-bridge-tab-parameters",
  },
  {
    value: "endpoints",
    label: t("settings.localGateway.snippets.apiReferenceTab"),
    testId: "gateway-bridge-tab-endpoints",
  },
]);

const mcpJsonSnippet = computed(() =>
  props.authMethod === "oauth"
    ? buildMcpOAuthJsonConfig(props.mcpUrl)
    : buildMcpJsonConfig(props.mcpUrl, props.token),
);
const bridgeProbeSnippet = computed(() => buildLocalBridgeProbeCommand(props.bridgeUrl, props.token));
const bridgeEndpoints = computed(() => buildLocalBridgeEndpoints(props.bridgeUrl, props.token));
const connectionParameters = computed(() =>
  buildConnectionParameters(
    props.surface,
    isMcp.value ? props.mcpUrl : props.bridgeUrl,
    props.token,
    props.authMethod,
  ),
);
</script>

<template>
  <div class="space-y-3">
    <div
      v-if="!gatewayRunning"
      data-testid="gateway-stopped-snippet-notice"
      class="flex items-start gap-2 rounded-lg border border-stroke-default bg-surface-muted/70 px-3 py-2 text-caption text-fg-secondary"
    >
      <AlertCircle class="mt-0.5 size-3.5 shrink-0 text-fg-tertiary" />
      <span>{{ t("settings.localGateway.snippets.gatewayStoppedNotice") }}</span>
    </div>

    <div v-if="isMcp" class="space-y-2.5">
      <TabsRoot v-model="activeMcpTab">
        <UiSegmentedTabs :label="t('settings.localGateway.snippets.mcpTitle')" :items="mcpTabs" />
      </TabsRoot>

      <div
        v-if="activeMcpTab === 'mcpJson'"
        class="relative overflow-hidden rounded-lg border border-stroke-default bg-surface-muted/70"
      >
        <UiCopyButton :text="mcpJsonSnippet" class="absolute top-2 right-2" />
        <pre
          data-testid="gateway-snippet-code"
          class="max-h-56 overflow-auto py-3 pr-11 pl-3 font-mono text-caption leading-relaxed text-fg-primary select-all"
        ><code>{{ mcpJsonSnippet }}</code></pre>
      </div>

      <div
        v-else
        data-testid="gateway-connection-parameters"
        class="divide-y divide-stroke-divider overflow-hidden rounded-lg border border-stroke-default bg-surface-muted/60"
      >
        <div
          v-for="param in connectionParameters"
          :key="param.key"
          class="flex items-center justify-between gap-3 px-3 py-2"
        >
          <div class="min-w-0 flex-1">
            <div class="text-caption-sm text-fg-secondary">{{ t(param.labelKey) }}</div>
            <div class="mt-0.5 truncate font-mono text-caption text-fg-primary select-all">
              {{ param.value }}
            </div>
          </div>
          <UiCopyButton :text="param.value" />
        </div>
      </div>
    </div>

    <div v-else class="space-y-2.5">
      <TabsRoot v-model="activeBridgeTab">
        <UiSegmentedTabs :label="t('settings.localGateway.snippets.bridgeTitle')" :items="bridgeTabs" />
      </TabsRoot>

      <div v-if="activeBridgeTab === 'parameters'" class="space-y-3">
        <div
          data-testid="gateway-connection-parameters"
          class="divide-y divide-stroke-divider overflow-hidden rounded-lg border border-stroke-default bg-surface-muted/60"
        >
          <div
            v-for="param in connectionParameters"
            :key="param.key"
            class="flex items-center justify-between gap-3 px-3 py-2"
          >
            <div class="min-w-0 flex-1">
              <div class="text-caption-sm text-fg-secondary">{{ t(param.labelKey) }}</div>
              <div class="mt-0.5 truncate font-mono text-caption text-fg-primary select-all">
                {{ param.value }}
              </div>
            </div>
            <UiCopyButton :text="param.value" />
          </div>
        </div>

        <div class="space-y-1.5">
          <span class="block text-caption font-medium text-fg-secondary">
            {{ t("settings.localGateway.snippets.bridgeTitle") }}
          </span>
          <div class="relative overflow-hidden rounded-lg border border-stroke-default bg-surface-muted/70">
            <UiCopyButton :text="bridgeProbeSnippet" class="absolute top-2 right-2" />
            <pre
              data-testid="gateway-snippet-code"
              class="max-h-48 overflow-auto py-3 pr-11 pl-3 font-mono text-caption leading-relaxed text-fg-primary select-all"
            ><code>{{ bridgeProbeSnippet }}</code></pre>
          </div>
        </div>
      </div>

      <GatewayBridgeApiReference v-else :endpoints="bridgeEndpoints" />
    </div>
  </div>
</template>
