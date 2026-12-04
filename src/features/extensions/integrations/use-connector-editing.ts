import { cloneDeep, isEqual } from "es-toolkit";
import { computed, ref, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { createMcpServer } from "../../../foundation/extensions/connection-operations";
import {
  deleteConnectorDefinition,
  updateConnectorDefinition,
} from "../../../foundation/extensions/connector-operations";
import { useSettingsEditorLeave } from "../../../foundation/lifecycle/use-settings-editor-leave";
import type { ConnectorDefinition } from "../../../shared/contracts/generated/extensions/ConnectorDefinition";
import { confirmAction } from "../../../shared/ui/confirm-action";
import { buildEndpointFields } from "../mcp-servers/endpoint-fields";
import { useExtensionChanges } from "../use-extension-changes";
import { connectorDraft } from "./connector-draft";
export function useConnectorEditing() {
  const { t } = useI18n();
  const changes = useExtensionChanges();
  const editing = shallowRef(false);
  const draft = ref(connectorDraft());
  const baseline = ref(connectorDraft());
  const endpointFields = ref(buildEndpointFields(draft.value.endpoint));
  const baselineEndpointFields = ref(cloneDeep(endpointFields.value));
  const dirty = computed(
    () =>
      editing.value &&
      (!isEqual(draft.value, baseline.value) || !isEqual(endpointFields.value, baselineEndpointFields.value)),
  );
  watch(
    () => draft.value.endpoint.type,
    () => {
      endpointFields.value = buildEndpointFields(draft.value.endpoint);
    },
  );
  function edit(connector?: ConnectorDefinition) {
    const editable = connector ? cloneDeep(connector) : connectorDraft();
    draft.value = { ...editable, endpoint: editable.endpoint! };
    baseline.value = cloneDeep(draft.value);
    endpointFields.value = buildEndpointFields(draft.value.endpoint);
    baselineEndpointFields.value = cloneDeep(endpointFields.value);
    editing.value = true;
  }

  const closeEditor = useSettingsEditorLeave({
    pending: changes.pendingChange,
    dirty: () => dirty.value,
    confirmDiscard,
    close() {
      editing.value = false;
    },
  });

  function save() {
    return changes.track(async () => {
      const change = draft.value.id
        ? await updateConnectorDefinition(draft.value)
        : await createMcpServer(draft.value);
      editing.value = false;
      return change;
    });
  }

  async function deleteConnector(connector: ConnectorDefinition) {
    if (
      await confirmAction({
        title: t("extensions.connectors.delete.title", { name: connector.name }),
        description: t("extensions.connectors.delete.description"),
        confirmLabel: t("common.delete"),
        danger: true,
      })
    )
      return changes.track(() => deleteConnectorDefinition(connector));
    return false;
  }

  function confirmDiscard() {
    return confirmAction({
      title: t("extensions.connectors.discard.title"),
      description: t("extensions.connectors.discard.description"),
      confirmLabel: t("common.discardChanges"),
      danger: true,
    });
  }
  return { changes, editing, draft, endpointFields, edit, closeEditor, save, deleteConnector };
}
