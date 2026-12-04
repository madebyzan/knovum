<script setup lang="ts">
import { Plug, Unplug } from "@lucide/vue";
import { shallowRef } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../foundation/errors/error-format";
import { confirmAction } from "../../../shared/ui/confirm-action";
import UiBadge from "../../../shared/ui/UiBadge.vue";
import UiButton from "../../../shared/ui/UiButton.vue";
import UiSettingsEmptyState from "../../../shared/ui/UiSettingsEmptyState.vue";
import UiSettingsSection from "../../../shared/ui/UiSettingsSection.vue";
import type { McpConnectedClient } from "../contracts/generated/McpConnectedClient";

const props = defineProps<{
  clients: readonly McpConnectedClient[];
  revokeClient: (authorizationId: string) => Promise<void>;
}>();
const { t, d } = useI18n();
const revoking = shallowRef<string>();

function spaceTitle(client: McpConnectedClient) {
  return client.spaceTitle ?? t("settings.mcpAccess.clients.unavailableSpace");
}

async function revoke(client: McpConnectedClient) {
  const confirmed = await confirmAction({
    title: t("settings.mcpAccess.revoke.title", { client: client.clientName }),
    description: t("settings.mcpAccess.revoke.description", { space: spaceTitle(client) }),
    confirmLabel: t("settings.mcpAccess.revoke.action"),
    danger: true,
  });
  if (!confirmed) return;
  revoking.value = client.authorizationId;
  try {
    await props.revokeClient(client.authorizationId);
  } catch (error) {
    toast.error(t("settings.mcpAccess.revoke.failed"), { description: getErrorMessage(error) });
  } finally {
    revoking.value = undefined;
  }
}
</script>

<template>
  <UiSettingsSection :title="t('settings.mcpAccess.clients.title')">
    <article
      v-for="client in clients"
      :key="client.authorizationId"
      class="flex min-h-14 items-center gap-3 border-b border-stroke-divider px-4 py-2 last:border-b-0"
    >
      <Plug class="size-3.5 shrink-0 text-fg-secondary" :stroke-width="1.55" />
      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-2">
          <span class="truncate text-label font-medium text-fg-primary">{{ client.clientName }}</span>
          <UiBadge>
            {{
              client.canWrite
                ? t("settings.mcpAccess.clients.readWrite")
                : t("settings.mcpAccess.clients.readOnly")
            }}
          </UiBadge>
        </div>
        <div class="mt-0.5 truncate text-caption text-fg-secondary">
          {{ spaceTitle(client) }} ·
          {{ t("settings.mcpAccess.clients.lastUsed", { date: d(client.lastUsedAt, "short") }) }}
        </div>
      </div>
      <UiButton
        size="sm"
        variant="ghost"
        :disabled="revoking === client.authorizationId"
        @click="revoke(client)"
      >
        <Unplug class="size-3" />{{ t("settings.mcpAccess.revoke.action") }}
      </UiButton>
    </article>
    <UiSettingsEmptyState
      v-if="clients.length === 0"
      :icon="Plug"
      :message="t('settings.mcpAccess.clients.empty')"
    />
  </UiSettingsSection>
</template>
