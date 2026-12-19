import { computed, onScopeDispose, provide, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import { confirmAction } from "../../../foundation/confirm-action/confirm-action";
import {
  createMcpConnection,
  deleteMcpConnection,
} from "../../../foundation/extensions/connection-operations";
import { useSettingsLeaveContext } from "../../../foundation/lifecycle/use-settings-leave-context";
import { ApplicationLeaveCancelled } from "../../../shared/contracts/application-leave";
import type { ConnectorDefinition } from "../../../shared/contracts/generated/extensions/ConnectorDefinition";
import type { McpConnection } from "../../../shared/contracts/generated/extensions/McpConnection";
import {
  createSettingsLeaveFlow,
  settingsLeaveCoordinatorKey,
  type SettingsLeaveParticipant,
} from "../../../shared/contracts/settings-leave";
import { useExtensionChanges } from "../use-extension-changes";

interface ConnectorConnectionsOptions {
  connector: () => ConnectorDefinition;
  connections: () => McpConnection[];
}

export function useConnectorConnections(options: ConnectorConnectionsOptions) {
  const { t } = useI18n();
  const adding = shallowRef(false);
  const changes = useExtensionChanges();
  const name = shallowRef("");
  const selectedConnectionId = shallowRef("");
  const selected = computed(() => options.connections().find(({ id }) => id === selectedConnectionId.value));
  const outerLeaveCoordinator = useSettingsLeaveContext();
  const childLeaveParticipants = new Set<SettingsLeaveParticipant>();
  const childLeave = createSettingsLeaveFlow(childLeaveParticipants);

  provide(settingsLeaveCoordinatorKey, {
    register(participant) {
      childLeaveParticipants.add(participant);
      return () => childLeaveParticipants.delete(participant);
    },
    async requestLeave() {
      if (!(await allowChildLeave())) throw new ApplicationLeaveCancelled();
    },
  });

  async function allowChildLeave() {
    if (!(await childLeave.prepare())) return false;
    childLeave.finalize();
    return true;
  }
  async function prepareLeave() {
    const admitted = changes.pendingChange();
    if (admitted && !(await admitted)) return false;
    if (adding.value && name.value.trim() && !(await confirmDiscard())) return false;
    return childLeave.prepare();
  }
  const unregister = outerLeaveCoordinator.register({
    prepare: prepareLeave,
    finalize() {
      adding.value = false;
      name.value = "";
      childLeave.finalize();
    },
  });
  onScopeDispose(unregister);

  async function create() {
    if (!(await allowChildLeave())) return;
    await changes.track(async () => {
      const connection = await createMcpConnection(options.connector().id, name.value);
      selectedConnectionId.value = connection.id;
      name.value = "";
      adding.value = false;
    });
  }

  async function toggleAdding() {
    if (adding.value && name.value.trim() && !(await confirmDiscard())) return;
    adding.value = !adding.value;
    if (!adding.value) name.value = "";
  }

  async function toggleSelected(connectionId: string) {
    if (!(await allowChildLeave())) return;
    selectedConnectionId.value = selectedConnectionId.value === connectionId ? "" : connectionId;
  }

  async function deleteConnection(connection: McpConnection) {
    if (
      !(await confirmAction({
        title: t("extensions.connections.delete.title", { name: connection.name }),
        description: t("extensions.connections.delete.description"),
        confirmLabel: t("common.delete"),
        danger: true,
      }))
    )
      return;
    await changes.track(() => deleteMcpConnection(connection));
  }

  function confirmDiscard() {
    return confirmAction({
      title: t("extensions.connections.discard.title"),
      description: t("extensions.connections.discard.description"),
      confirmLabel: t("common.discardChanges"),
      danger: true,
    });
  }

  return {
    adding,
    changes,
    name,
    selectedConnectionId,
    selected,
    create,
    toggleAdding,
    toggleSelected,
    deleteConnection,
  };
}
