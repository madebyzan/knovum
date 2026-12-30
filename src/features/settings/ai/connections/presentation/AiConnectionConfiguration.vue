<script setup lang="ts">
import { Activity, ChevronDown, ChevronRight, CircleAlert, CircleCheck, Settings, Trash2 } from "@lucide/vue";
import { shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { AiModelSettings } from "../../../../../foundation/ai/schema/model-settings";
import { useCloudAccountStore } from "../../../../../foundation/cloud-account/cloud-account-store";
import { getErrorMessage } from "../../../../../foundation/errors/error-format";
import type { AiConnectionSettings } from "../../../../../shared/contracts/generated/ai/AiConnectionSettings";
import type { ExternalAgentSettings } from "../../../../../shared/contracts/generated/ai/ExternalAgentSettings";
import type { ProviderDescriptor } from "../../../../../shared/contracts/generated/ai/ProviderDescriptor";
import UiBadge from "../../../../../shared/ui/UiBadge.vue";
import UiButton from "../../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../../shared/ui/UiIconButton.vue";
import UiSpinner from "../../../../../shared/ui/UiSpinner.vue";
import UiSwitch from "../../../../../shared/ui/UiSwitch.vue";
import { probeProviderConnection, type ConnectionProbeReceipt } from "../../providers";
import AiConnectionModels from "./AiConnectionModels.vue";
import AiProviderLogo from "./AiProviderLogo.vue";

const props = defineProps<{
  connection: AiConnectionSettings;
  allConnections: readonly AiConnectionSettings[];
  desktopAgents?: readonly ExternalAgentSettings[] | undefined;
  provider: ProviderDescriptor;
  providers: readonly ProviderDescriptor[];
  expanded: boolean;
  busy: boolean;
  defaults: AiModelSettings["defaults"];
  credentialRevision?: number | undefined;
}>();
const emit = defineEmits<{
  toggleExpand: [];
  edit: [];
  remove: [];
  toggleEnabled: [enabled: boolean];
}>();
const { t } = useI18n();
const cloudAccount = useCloudAccountStore();
watch(
  () => props.provider.isManaged,
  (isManaged) => {
    if (isManaged) {
      void cloudAccount.ensureLoaded();
    }
  },
  { immediate: true },
);

const probing = shallowRef(false);
const probeReceipt = shallowRef<ConnectionProbeReceipt>();
const probeError = shallowRef<string>();

watch(
  () => [
    props.connection.id,
    props.connection.baseUrl,
    props.connection.provider,
    props.connection.enabled,
    props.credentialRevision,
  ],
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
  <div>
    <div
      role="button"
      tabindex="0"
      :aria-expanded="expanded"
      class="focus-visible:outline-inset group flex cursor-pointer items-center justify-between gap-4 px-4 py-3 transition-colors duration-100 ease-standard focus-visible:outline-2 focus-visible:outline-stroke-focus"
      :class="!expanded && 'hover:bg-surface-muted/70'"
      @click="emit('toggleExpand')"
      @keydown.enter.prevent="emit('toggleExpand')"
      @keydown.space.prevent="emit('toggleExpand')"
    >
      <div class="flex min-w-0 flex-1 items-center gap-3">
        <component
          :is="expanded ? ChevronDown : ChevronRight"
          class="size-3.5 shrink-0 text-fg-tertiary transition-colors duration-100 group-hover:text-fg-primary"
          aria-hidden="true"
        />
        <span
          aria-hidden="true"
          class="flex size-8 shrink-0 items-center justify-center rounded-md border border-stroke-divider bg-surface-panel"
        >
          <AiProviderLogo :provider="provider" />
        </span>
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2">
            <span
              class="truncate text-body-lg font-medium text-fg-primary"
              :class="!connection.enabled && 'opacity-60'"
            >
              {{ connection.name }}
            </span>
            <span class="shrink-0 text-caption text-fg-tertiary tabular-nums">
              {{ t("settings.ai.models.count", { count: connection.models.length }) }}
            </span>
            <UiBadge
              v-if="provider.isManaged"
              size="sm"
              :variant="cloudAccount.signedIn ? 'success' : 'warning'"
            >
              {{
                cloudAccount.signedIn
                  ? t("settings.account.managedProvider.badgeConnected")
                  : t("settings.account.managedProvider.badgeSignIn")
              }}
            </UiBadge>
          </div>
          <p class="truncate font-mono text-caption-sm text-fg-tertiary" :title="connection.baseUrl">
            <template v-if="connection.name !== provider.displayName">
              <span class="font-sans text-fg-secondary">{{ provider.displayName }}</span>
              <span class="mx-1.5 text-fg-tertiary">·</span>
            </template>
            {{ connection.baseUrl }}
          </p>
        </div>
      </div>

      <div class="flex shrink-0 items-center gap-1" @click.stop>
        <span
          v-if="probeReceipt"
          data-testid="connection-probe-success"
          class="mr-1 inline-flex items-center gap-1 text-caption text-fg-success tabular-nums"
        >
          <CircleCheck class="size-3.5" />
          {{ t("settings.ai.connections.probe.ok", { ms: probeReceipt.latencyMs }) }}
        </span>
        <UiButton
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
        <UiIconButton :label="t('common.settings')" size="sm" tooltip :disabled="busy" @click="emit('edit')">
          <Settings class="size-3.5" />
        </UiIconButton>
        <UiIconButton
          :label="t('settings.ai.connections.delete.action')"
          size="sm"
          tooltip
          class="hover:text-fg-danger"
          :disabled="busy"
          @click="emit('remove')"
        >
          <Trash2 class="size-3.5" />
        </UiIconButton>
        <span aria-hidden="true" class="mx-1.5 h-4 w-px bg-stroke-divider" />
        <UiSwitch
          :model-value="connection.enabled"
          :disabled="busy"
          :label="t(connection.enabled ? 'common.disable' : 'common.enable', { name: connection.name })"
          @update:model-value="emit('toggleEnabled', $event)"
        />
      </div>
    </div>

    <p
      v-if="probeError"
      data-testid="connection-probe-error"
      role="alert"
      class="rounded-control mx-4 mb-3 flex items-start gap-1.5 border border-stroke-danger/25 bg-surface-danger-subtle px-3 py-2 text-caption text-fg-danger"
    >
      <CircleAlert class="mt-0.5 size-3.5 shrink-0" />
      <span class="min-w-0 break-words">{{ probeError }}</span>
    </p>

    <div v-if="expanded" class="min-w-0 border-t border-stroke-divider bg-surface-panel px-4 py-3">
      <AiConnectionModels
        :connection="connection"
        :all-connections="allConnections"
        :desktop-agents="desktopAgents"
        :providers="providers"
        :defaults="defaults"
      />
    </div>
  </div>
</template>
