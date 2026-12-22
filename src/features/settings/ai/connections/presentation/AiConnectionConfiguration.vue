<script setup lang="ts">
import { Activity, CheckCircle2, CircleAlert, Server, Settings, Trash2 } from "@lucide/vue";
import { shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { AiModelSettings } from "../../../../../foundation/ai/schema/model-settings";
import { getErrorMessage } from "../../../../../foundation/errors/error-format";
import type { AiConnectionSettings } from "../../../../../shared/contracts/generated/ai/AiConnectionSettings";
import type { ProviderDescriptor } from "../../../../../shared/contracts/generated/ai/ProviderDescriptor";
import type { RoutingPurpose } from "../../../../../shared/contracts/generated/ai/RoutingPurpose";
import UiBadge from "../../../../../shared/ui/UiBadge.vue";
import UiButton from "../../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../../shared/ui/UiIconButton.vue";
import UiSpinner from "../../../../../shared/ui/UiSpinner.vue";
import UiSwitch from "../../../../../shared/ui/UiSwitch.vue";
import { probeProviderConnection, type ConnectionProbeReceipt } from "../../providers";
import { LOGO_BY_PROVIDER } from "../provider-logos";
import AiConnectionModels from "./AiConnectionModels.vue";

const props = defineProps<{
  connection: AiConnectionSettings;
  allConnections: readonly AiConnectionSettings[];
  provider: ProviderDescriptor;
  providers: readonly ProviderDescriptor[];
  busy: boolean;
  defaults: AiModelSettings["defaults"];
  createModelRequest?: { purpose: RoutingPurpose } | undefined;
}>();
const emit = defineEmits<{ edit: []; remove: []; toggleEnabled: [enabled: boolean] }>();
const { t } = useI18n();

const probing = shallowRef(false);
const probeReceipt = shallowRef<ConnectionProbeReceipt>();
const probeError = shallowRef<string>();

watch(
  () => props.connection.id,
  () => {
    probeReceipt.value = undefined;
    probeError.value = undefined;
  },
);

async function testConnection() {
  if (probing.value) return;
  probing.value = true;
  probeError.value = undefined;
  try {
    probeReceipt.value = await probeProviderConnection(props.connection.id);
  } catch (cause) {
    probeReceipt.value = undefined;
    probeError.value = getErrorMessage(cause);
  } finally {
    probing.value = false;
  }
}
</script>

<template>
  <div class="min-w-0 overflow-hidden rounded-panel border border-stroke-default bg-surface-raised">
    <div class="space-y-3 p-4">
      <div class="flex items-start justify-between gap-3">
        <div class="flex min-w-0 items-center gap-3">
          <span
            aria-hidden="true"
            class="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-panel"
          >
            <img
              v-if="LOGO_BY_PROVIDER[connection.provider]"
              :src="LOGO_BY_PROVIDER[connection.provider]?.src"
              alt=""
              class="size-5 object-contain"
              :class="LOGO_BY_PROVIDER[connection.provider]?.monochrome && 'dark:invert'"
            />
            <Server v-else class="size-5 text-fg-secondary" />
          </span>
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <h3 class="truncate text-body-lg font-semibold text-fg-primary">{{ connection.name }}</h3>
              <UiBadge size="sm" :variant="provider.isLocal ? 'accent' : 'neutral'">
                {{
                  t(
                    provider.isLocal
                      ? "settings.ai.connections.planes.local"
                      : "settings.ai.connections.planes.cloud",
                  )
                }}
              </UiBadge>
            </div>
            <p class="truncate text-caption text-fg-secondary">{{ provider.displayName }}</p>
          </div>
        </div>

        <div class="flex shrink-0 items-center gap-1.5">
          <UiSwitch
            :model-value="connection.enabled"
            :disabled="busy"
            :label="t(connection.enabled ? 'common.disable' : 'common.enable', { name: connection.name })"
            @update:model-value="emit('toggleEnabled', $event)"
          />
          <UiIconButton :label="t('common.settings')" size="sm" :disabled="busy" @click="emit('edit')">
            <Settings class="size-4" />
          </UiIconButton>
          <UiIconButton
            :label="t('settings.ai.connections.delete.action')"
            size="sm"
            class="hover:text-fg-danger"
            :disabled="busy"
            @click="emit('remove')"
          >
            <Trash2 class="size-4" />
          </UiIconButton>
        </div>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-panel px-3 py-2">
        <div class="min-w-0 flex-1">
          <p class="truncate font-mono text-caption text-fg-secondary" :title="connection.baseUrl">
            {{ connection.baseUrl }}
          </p>
        </div>
        <div class="flex shrink-0 items-center gap-2">
          <span
            v-if="probeReceipt"
            data-testid="connection-probe-success"
            class="inline-flex items-center gap-1 text-caption text-fg-success tabular-nums"
          >
            <CheckCircle2 class="size-3.5" />
            {{ t("settings.ai.connections.probe.ok", { ms: probeReceipt.latencyMs }) }}
          </span>
          <UiButton
            v-if="provider.supportsModelListing"
            size="sm"
            variant="ghost"
            :disabled="busy || probing || !connection.enabled"
            data-testid="connection-probe-trigger"
            @click="testConnection"
          >
            <UiSpinner v-if="probing" size="sm" />
            <Activity v-else class="size-3.5" />
            {{ t("settings.ai.connections.probe.action") }}
          </UiButton>
        </div>
      </div>

      <p
        v-if="probeError"
        data-testid="connection-probe-error"
        role="alert"
        class="flex items-start gap-1.5 text-caption text-fg-danger"
      >
        <CircleAlert class="mt-0.5 size-3.5 shrink-0" />
        <span class="min-w-0 break-words">{{ probeError }}</span>
      </p>
    </div>

    <AiConnectionModels
      :connection="connection"
      :all-connections="allConnections"
      :providers="providers"
      :defaults="defaults"
      :create-request="createModelRequest"
    />
  </div>
</template>
