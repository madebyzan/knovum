<script setup lang="ts">
import { Code2, KeyRound, MoreHorizontal, Pencil, Plus, QrCode, RefreshCw, Trash2 } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { GatewayClient } from "../../../../shared/contracts/generated/settings/GatewayClient";
import UiBadge from "../../../../shared/ui/UiBadge.vue";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiDropdownMenu from "../../../../shared/ui/UiDropdownMenu.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiSettingsSection from "../../../../shared/ui/UiSettingsSection.vue";
import UiSwitch from "../../../../shared/ui/UiSwitch.vue";
import { GATEWAY_ACCESS_LEVEL_LABEL_KEYS, GATEWAY_SURFACE_LABEL_KEYS } from "../local-gateway-labels";
import type { GatewaySpaceOption } from "../local-gateway-operations";

const props = defineProps<{
  clients: readonly GatewayClient[];
  spaces: readonly GatewaySpaceOption[];
  gatewayRunning: boolean;
  busy: boolean;
}>();

const emit = defineEmits<{
  create: [];
  openPairing: [];
  viewSnippets: [client: GatewayClient];
  edit: [client: GatewayClient];
  toggleEnabled: [client: GatewayClient, enabled: boolean];
  rotateToken: [client: GatewayClient];
  revoke: [client: GatewayClient];
}>();

const { t, d } = useI18n();

const spaceTitleById = computed(() => {
  const map = new Map<string, string>();
  for (const space of props.spaces) {
    map.set(space.id, space.kind === "inbox" ? t("spaces.space.inbox") : space.title);
  }
  return map;
});

function formatScope(client: GatewayClient): string {
  if (!client.allowedSpaceIds) {
    return t("settings.localGateway.scope.allSpaces");
  }
  return t(
    "settings.localGateway.scope.spaceCount",
    { count: client.allowedSpaceIds.length },
    client.allowedSpaceIds.length,
  );
}

function scopeTooltip(client: GatewayClient): string | undefined {
  if (!client.allowedSpaceIds) return undefined;
  return client.allowedSpaceIds.map((id) => spaceTitleById.value.get(id) ?? id).join(", ");
}

function menuItemsFor(client: GatewayClient) {
  const items = [
    {
      id: "edit",
      label: t("common.edit"),
      icon: Pencil,
      disabled: props.busy,
      onSelect: () => emit("edit", client),
    },
  ];
  if (client.authMethod !== "oauth") {
    items.push({
      id: "rotate",
      label: t("settings.localGateway.clients.rotateAction"),
      icon: RefreshCw,
      disabled: props.busy,
      onSelect: () => emit("rotateToken", client),
    });
  }
  return [
    ...items,
    { id: "sep", separator: true },
    {
      id: "revoke",
      label: t("settings.localGateway.clients.revokeAction"),
      icon: Trash2,
      destructive: true,
      disabled: props.busy,
      onSelect: () => emit("revoke", client),
    },
  ];
}
</script>

<template>
  <UiSettingsSection>
    <div v-if="clients.length === 0" class="flex flex-col items-center px-6 py-9 text-center">
      <div class="flex size-9 items-center justify-center rounded-lg bg-surface-control text-fg-tertiary">
        <KeyRound class="size-4" :stroke-width="1.6" aria-hidden="true" />
      </div>
      <p class="mt-3 max-w-md text-body text-fg-secondary">
        {{ t("settings.localGateway.clients.empty") }}
      </p>
      <div class="mt-4 flex items-center gap-2">
        <UiButton size="sm" variant="primary" :disabled="busy" @click="emit('create')">
          <Plus class="size-3.5" />
          {{ t("settings.localGateway.clients.createAction") }}
        </UiButton>
        <UiButton
          size="sm"
          variant="secondary"
          :disabled="busy || !gatewayRunning"
          :title="gatewayRunning ? undefined : t('settings.localGateway.pairing.requireRunningHint')"
          @click="emit('openPairing')"
        >
          <QrCode class="size-3.5" />
          {{ t("settings.localGateway.pairing.action") }}
        </UiButton>
      </div>
    </div>

    <div v-else class="divide-y divide-stroke-divider">
      <div
        v-for="client in clients"
        :key="client.id"
        :data-testid="`gateway-client-row-${client.id}`"
        class="flex items-center justify-between gap-4 px-4 py-3 transition-opacity"
        :class="client.enabled ? '' : 'opacity-60'"
      >
        <div class="min-w-0 flex-1 space-y-1">
          <div class="flex items-center gap-2">
            <span class="truncate text-label font-medium text-fg-primary">
              {{ client.name }}
            </span>
            <UiBadge
              :variant="client.surface === 'external_mcp' ? 'accent' : 'neutral'"
              :class="client.surface === 'external_mcp' ? '' : 'bg-surface-control'"
              size="sm"
            >
              {{ t(GATEWAY_SURFACE_LABEL_KEYS[client.surface]) }}
            </UiBadge>
            <UiBadge
              v-if="client.authMethod === 'oauth'"
              data-testid="gateway-client-oauth-badge"
              variant="neutral"
              class="bg-surface-control"
              size="sm"
            >
              {{ t("settings.localGateway.clients.oauthBadge") }}
            </UiBadge>
            <UiBadge v-if="!client.enabled" variant="neutral" class="bg-surface-control" size="sm">
              {{ t("settings.localGateway.clients.disabledBadge") }}
            </UiBadge>
          </div>
          <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-caption text-fg-secondary">
            <span>{{ t(GATEWAY_ACCESS_LEVEL_LABEL_KEYS[client.accessLevel]) }}</span>
            <span aria-hidden="true" class="text-fg-tertiary">/</span>
            <span :title="scopeTooltip(client)">{{ formatScope(client) }}</span>
            <span aria-hidden="true" class="text-fg-tertiary">/</span>
            <span v-if="client.authMethod === 'oauth'" class="text-fg-tertiary">
              {{ t("settings.localGateway.oauth.protocolBadge") }}
            </span>
            <span v-else class="font-mono text-fg-tertiary">{{ client.tokenPrefix }}…</span>
            <span aria-hidden="true" class="text-fg-tertiary">/</span>
            <span class="text-fg-tertiary">
              {{
                client.lastUsedAt
                  ? t("settings.localGateway.clients.lastUsedAt", {
                      time: d(client.lastUsedAt, "short"),
                    })
                  : t("settings.localGateway.clients.neverUsed")
              }}
            </span>
          </div>
        </div>

        <div class="flex shrink-0 items-center gap-1.5">
          <UiSwitch
            :model-value="client.enabled"
            :disabled="busy"
            :label="t(client.enabled ? 'common.disable' : 'common.enable', { name: client.name })"
            @update:model-value="(enabled) => emit('toggleEnabled', client, enabled)"
          />
          <UiIconButton
            size="sm"
            tooltip
            :data-testid="`gateway-client-snippets-${client.id}`"
            :label="t('settings.localGateway.clients.snippetsAction')"
            @click="emit('viewSnippets', client)"
          >
            <Code2 class="size-3.5" />
          </UiIconButton>
          <UiDropdownMenu :items="menuItemsFor(client)">
            <template #trigger>
              <UiIconButton
                size="sm"
                :disabled="busy"
                :data-testid="`gateway-client-menu-${client.id}`"
                :label="t('settings.localGateway.clients.moreActions')"
              >
                <MoreHorizontal class="size-3.5" />
              </UiIconButton>
            </template>
          </UiDropdownMenu>
        </div>
      </div>
    </div>
  </UiSettingsSection>
</template>
