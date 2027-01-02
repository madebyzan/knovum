<script setup lang="ts">
import { Plus, QrCode, RefreshCw, Trash2 } from "@lucide/vue";
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from "reka-ui";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import { getErrorMessage } from "../../foundation/errors/error-format";
import type { CreateGatewayClientRequest } from "../../shared/contracts/generated/settings/CreateGatewayClientRequest";
import type { GatewayClient } from "../../shared/contracts/generated/settings/GatewayClient";
import type { IssuedGatewayClient } from "../../shared/contracts/generated/settings/IssuedGatewayClient";
import type { UpdateGatewayClientRequest } from "../../shared/contracts/generated/settings/UpdateGatewayClientRequest";
import UiButton from "../../shared/ui/UiButton.vue";
import UiSettingsHeaderActions from "../../shared/ui/UiSettingsHeaderActions.vue";
import UiSpinner from "../../shared/ui/UiSpinner.vue";
import { createLocalGatewayActions } from "./local-gateway-actions";
import { resolveGatewayStatusPresentation } from "./local-gateway-labels";
import { buildGatewayEndpoints, DEFAULT_GATEWAY_PORT } from "./local-gateway-validation";
import GatewayAuditSection from "./presentation/GatewayAuditSection.vue";
import GatewayClientDialog from "./presentation/GatewayClientDialog.vue";
import GatewayClientsSection from "./presentation/GatewayClientsSection.vue";
import GatewayCompanionExtensionSection from "./presentation/GatewayCompanionExtensionSection.vue";
import GatewayLoadFailure from "./presentation/GatewayLoadFailure.vue";
import GatewayPairingDialog from "./presentation/GatewayPairingDialog.vue";
import GatewayServiceSection from "./presentation/GatewayServiceSection.vue";
import { useLocalGateway } from "./use-local-gateway";

const { t } = useI18n();
const gateway = useLocalGateway();
const translate = (key: string, params?: Record<string, unknown>) => (params ? t(key, params) : t(key));
const actions = createLocalGatewayActions(gateway, translate);

const activeTab = ref<"clients" | "audit">("clients");
const clientDialogOpen = ref(false);
const pairingDialogOpen = ref(false);
const editingClient = ref<GatewayClient | null>(null);
const issuedClient = ref<IssuedGatewayClient | null>(null);
const snippetsClient = ref<GatewayClient | null>(null);

watch(clientDialogOpen, (isOpen) => {
  if (!isOpen) {
    issuedClient.value = null;
    editingClient.value = null;
    snippetsClient.value = null;
  }
});

watch(pairingDialogOpen, (isOpen) => {
  if (!isOpen) gateway.clearLastPairedClient();
});

const status = computed(() => gateway.statusQuery.data.value);
const companionExtension = computed(() => gateway.companionExtensionQuery.data.value);
const gatewayRunning = computed(() => Boolean(status.value?.running));
const clients = computed(() => gateway.clientsQuery.data.value ?? []);
const auditEntries = computed(() => gateway.auditLogQuery.data.value ?? []);
const spaces = computed(() => gateway.spacesQuery.data.value ?? []);

const statusAppearance = computed(() =>
  status.value ? resolveGatewayStatusPresentation(status.value, translate) : null,
);

const workspaceTabs = computed(() => [
  {
    value: "clients" as const,
    id: "settings-local-gateway-clients",
    label: t("settings.localGateway.clients.title"),
    count: clients.value.length,
  },
  {
    value: "audit" as const,
    id: "settings-local-gateway-audit",
    label: t("settings.localGateway.audit.title"),
    count: auditEntries.value.length,
  },
]);

const effectiveEndpoints = computed(() => {
  const current = status.value;
  const fallback = buildGatewayEndpoints(current?.port ?? DEFAULT_GATEWAY_PORT);
  return {
    mcpUrl: current?.mcpUrl ?? fallback.mcpUrl,
    bridgeUrl: current?.bridgeUrl ?? fallback.bridgeUrl,
  };
});

function openClientModal(next: {
  editing?: GatewayClient | null;
  issued?: IssuedGatewayClient | null;
  snippets?: GatewayClient | null;
}) {
  editingClient.value = next.editing ?? null;
  issuedClient.value = next.issued ?? null;
  snippetsClient.value = next.snippets ?? null;
  clientDialogOpen.value = true;
}

function openPairingDialog() {
  gateway.clearLastPairedClient();
  pairingDialogOpen.value = true;
}

async function handleCreateClient(request: CreateGatewayClientRequest) {
  const issued = await actions.createClient(request);
  if (issued) openClientModal({ issued });
}

async function handleUpdateClient(request: UpdateGatewayClientRequest) {
  if (await actions.updateClient(request)) clientDialogOpen.value = false;
}

async function handleToggleClient(client: GatewayClient, enabled: boolean) {
  await actions.updateClient({
    clientId: client.id,
    name: client.name,
    accessLevel: client.accessLevel,
    allowedSpaceIds: client.allowedSpaceIds,
    enabled,
  });
}

async function handleRotateClient(client: GatewayClient) {
  const issued = await actions.rotateClientToken(client);
  if (issued) openClientModal({ issued });
}

async function handleEnableFromPairing() {
  const current = status.value;
  if (!current) return;
  await actions.saveSettings({
    enabled: true,
    port: current.port,
    allowedExtensionIds: current.allowedExtensionIds,
  });
}
</script>

<template>
  <div class="space-y-6" data-testid="local-gateway-settings-pane">
    <UiSettingsHeaderActions v-if="statusAppearance">
      <span
        data-testid="gateway-status-badge"
        class="inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-caption font-medium tabular-nums select-none"
        :class="statusAppearance.pillClass"
      >
        <span class="size-1.5 shrink-0 rounded-full" :class="statusAppearance.dotClass" aria-hidden="true" />
        <span>{{ statusAppearance.label }}</span>
      </span>
    </UiSettingsHeaderActions>

    <p class="max-w-2xl text-body text-fg-secondary">{{ t("settings.localGateway.description") }}</p>

    <div
      v-if="gateway.statusQuery.isPending.value"
      role="status"
      class="flex items-center gap-2 py-8 text-caption text-fg-secondary"
    >
      <UiSpinner size="sm" />
      <span>{{ t("common.loading") }}</span>
    </div>

    <GatewayLoadFailure
      v-else-if="gateway.statusQuery.isError.value || !status"
      :message="
        gateway.statusQuery.error.value
          ? getErrorMessage(gateway.statusQuery.error.value)
          : t('settings.localGateway.loadFailed')
      "
      retry-test-id="gateway-load-retry"
      :retry-disabled="gateway.statusQuery.isFetching.value"
      @retry="gateway.statusQuery.refetch()"
    />

    <template v-else>
      <GatewayServiceSection
        :status="status"
        :busy="gateway.savingSettings.value"
        @save="actions.saveSettings"
      />

      <GatewayCompanionExtensionSection
        :extension="companionExtension"
        :opening="gateway.openingCompanionExtension.value"
        @open-folder="actions.openCompanionExtensionDir"
      />

      <TabsRoot v-model="activeTab" class="space-y-3">
        <div class="flex items-center justify-between gap-3">
          <TabsList class="inline-flex items-center gap-1" :aria-label="t('settings.localGateway.title')">
            <TabsTrigger
              v-for="tab in workspaceTabs"
              :id="tab.id"
              :key="tab.value"
              :value="tab.value"
              :data-testid="`gateway-tab-${tab.value}`"
              class="inline-flex h-(--knovum-control-height-md) items-center justify-center gap-1.5 rounded-md px-2.5 text-label text-fg-secondary outline-none hover:bg-surface-control-hover focus-visible:outline-2 focus-visible:outline-stroke-focus data-[state=active]:bg-surface-control data-[state=active]:font-medium data-[state=active]:text-fg-primary"
            >
              <span>{{ tab.label }}</span>
              <span class="text-caption text-fg-tertiary tabular-nums">{{ tab.count }}</span>
            </TabsTrigger>
          </TabsList>

          <div v-if="activeTab === 'clients'" class="flex shrink-0 items-center gap-2">
            <UiButton
              size="sm"
              variant="secondary"
              data-testid="gateway-open-pairing"
              :disabled="gateway.mutatingClient.value || !gatewayRunning"
              :title="gatewayRunning ? undefined : t('settings.localGateway.pairing.requireRunningHint')"
              @click="openPairingDialog"
            >
              <QrCode class="size-3.5" />{{ t("settings.localGateway.pairing.action") }}
            </UiButton>
            <UiButton
              size="sm"
              variant="primary"
              data-testid="gateway-create-client"
              :disabled="gateway.mutatingClient.value"
              @click="openClientModal({})"
            >
              <Plus class="size-3.5" />{{ t("settings.localGateway.clients.createAction") }}
            </UiButton>
          </div>

          <div v-else class="flex shrink-0 items-center gap-1.5">
            <UiButton
              size="sm"
              variant="ghost"
              data-testid="gateway-audit-refresh"
              :disabled="gateway.refreshingAudit.value || gateway.clearingAudit.value"
              @click="gateway.auditLogQuery.refetch()"
            >
              <RefreshCw class="size-3.5" :class="gateway.refreshingAudit.value && 'animate-spin'" />
              {{ t("settings.localGateway.audit.refreshAction") }}
            </UiButton>
            <UiButton
              v-if="auditEntries.length > 0"
              size="sm"
              variant="ghost"
              data-testid="gateway-audit-clear"
              :disabled="gateway.clearingAudit.value"
              @click="actions.clearAudit()"
            >
              <Trash2 class="size-3.5" />{{ t("settings.localGateway.audit.clearAction") }}
            </UiButton>
          </div>
        </div>

        <TabsContent value="clients" class="outline-none">
          <GatewayClientsSection
            :clients="clients"
            :spaces="spaces"
            :gateway-running="gatewayRunning"
            :busy="gateway.mutatingClient.value"
            @create="openClientModal({})"
            @open-pairing="openPairingDialog"
            @view-snippets="(client) => openClientModal({ snippets: client })"
            @edit="(client) => openClientModal({ editing: client })"
            @toggle-enabled="handleToggleClient"
            @rotate-token="handleRotateClient"
            @revoke="actions.revokeClient"
          />
        </TabsContent>
        <TabsContent value="audit" class="outline-none">
          <GatewayAuditSection :entries="auditEntries" :spaces="spaces" />
        </TabsContent>
      </TabsRoot>
    </template>

    <GatewayClientDialog
      v-model:open="clientDialogOpen"
      :editing-client="editingClient"
      :issued-client="issuedClient"
      :snippets-client="snippetsClient"
      :spaces="spaces"
      :mcp-url="effectiveEndpoints.mcpUrl"
      :bridge-url="effectiveEndpoints.bridgeUrl"
      :gateway-running="gatewayRunning"
      :busy="gateway.mutatingClient.value"
      @create="handleCreateClient"
      @update="handleUpdateClient"
    />

    <GatewayPairingDialog
      v-model:open="pairingDialogOpen"
      :challenge="gateway.pairingQuery.data.value ?? null"
      :paired-client-name="gateway.lastPairedClientName.value"
      :spaces="spaces"
      :bridge-url="effectiveEndpoints.bridgeUrl"
      :gateway-running="gatewayRunning"
      :busy="gateway.mutatingPairing.value || gateway.savingSettings.value"
      @generate="actions.generatePairing"
      @cancel-challenge="actions.cancelPairing"
      @expired="gateway.clearExpiredPairing()"
      @enable-gateway="handleEnableFromPairing"
    />
  </div>
</template>
