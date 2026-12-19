<script setup lang="ts">
import { Server, Trash2 } from "@lucide/vue";
import { shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import { confirmAction } from "../../../../foundation/confirm-action/confirm-action";
import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { deleteMcpConnection } from "../../../../foundation/extensions/connection-operations";
import { useSettingsLeaveContext } from "../../../../foundation/lifecycle/use-settings-leave-context";
import { isApplicationLeaveCancelled } from "../../../../shared/contracts/application-leave";
import type { ConnectorDefinition } from "../../../../shared/contracts/generated/extensions/ConnectorDefinition";
import type { McpConnection } from "../../../../shared/contracts/generated/extensions/McpConnection";
import UiButton from "../../../../shared/ui/UiButton.vue";
import type { ExtensionDestination } from "../../navigation/extension-destination";
import ExtensionAvailability from "../../presentation/ExtensionAvailability.vue";
import ExtensionInspectionHeader from "../../presentation/ExtensionInspectionHeader.vue";
import { useExtensionChanges } from "../../use-extension-changes";
import McpConnectionEnablement from "./McpConnectionEnablement.vue";
import McpConnectionSettings from "./McpConnectionSettings.vue";
const props = defineProps<{ connection: McpConnection; connector: ConnectorDefinition }>();
const emit = defineEmits<{ navigate: [destination: ExtensionDestination] }>();
const { t } = useI18n();
const leaveCoordinator = useSettingsLeaveContext();
const changes = useExtensionChanges();
const navigationError = shallowRef("");
async function prepareChange() {
  navigationError.value = "";
  try {
    await leaveCoordinator.requestLeave();
    return true;
  } catch (cause) {
    if (!isApplicationLeaveCancelled(cause)) navigationError.value = getErrorMessage(cause);
    return false;
  }
}
async function deleteConnection() {
  if (
    !(await confirmAction({
      title: t("extensions.connections.delete.title", { name: props.connection.name }),
      description: t("extensions.connections.delete.description"),
      confirmLabel: t("common.delete"),
      danger: true,
    }))
  )
    return;
  if (!(await prepareChange())) return;
  void changes.run(async () => {
    await deleteMcpConnection(props.connection);
    emit("navigate", { tab: "connectors" });
  });
}
</script>
<template>
  <section class="space-y-5">
    <ExtensionInspectionHeader
      :name="connection.name"
      :description="connector.name"
      :icon="Server"
      @back="$emit('navigate', { tab: 'connectors' })"
    >
      <template #status
        ><ExtensionAvailability
          class="mt-2"
          kind="connections"
          :extension-id="connection.id"
          :enabled="connection.enabled"
          :plugin-id="connector.pluginId"
      /></template>
      <UiButton
        v-if="!connector.pluginId"
        size="sm"
        variant="ghost"
        class="text-fg-danger"
        :disabled="changes.isPending.value"
        @click="deleteConnection"
        ><Trash2 class="size-3.5" />{{ $t("common.delete") }}</UiButton
      >
      <McpConnectionEnablement
        v-if="!connector.pluginId"
        :connection="connection"
        :configured="Boolean(connector.endpoint)"
        :disabled="changes.isPending.value"
      />
    </ExtensionInspectionHeader>
    <UiButton
      size="sm"
      variant="ghost"
      @click="$emit('navigate', { tab: 'connectors', connectorId: connector.id })"
      >{{ $t("extensions.connections.manageService") }}</UiButton
    >
    <p v-if="!connector.endpoint" class="text-caption text-fg-warning">
      {{ $t("extensions.connections.configureServiceFirst") }}
    </p>
    <p v-if="navigationError" role="alert" class="text-body text-fg-danger">{{ navigationError }}</p>
    <p v-if="changes.error.value" role="alert" class="text-body text-fg-danger">
      {{ getErrorMessage(changes.error.value) }}
    </p>
    <McpConnectionSettings :key="connection.id" :connection="connection" :connector="connector" />
  </section>
</template>
