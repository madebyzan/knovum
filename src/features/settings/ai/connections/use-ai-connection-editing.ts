import { computed, reactive, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import { routingSlotsUsingConnection, type RoutingSlotKey } from "../../../../foundation/ai/ai-execution";
import type { AiModelSettings } from "../../../../foundation/ai/schema/model-settings";
import { confirmAction } from "../../../../foundation/confirm-action/confirm-action";
import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { useSettingsEditorLeave } from "../../../../foundation/lifecycle/use-settings-editor-leave";
import type { AiConnectionSettings } from "../../../../shared/contracts/generated/ai/AiConnectionSettings";
import {
  removeAiConnection,
  saveAiConnection,
  setAiConnectionEnabled,
  type CascadeSlotReplacement,
} from "../connection-settings";
import { useAiEditorMutation } from "../use-ai-editor-mutation";
import type { AiConnectionSubmission } from "./draft";

interface ConnectionEditingOptions {
  connections: () => readonly AiConnectionSettings[];
  defaults: () => AiModelSettings["defaults"];
  providersAvailable: () => boolean;
}

interface PendingConnectionCascadeDelete {
  readonly connection: AiConnectionSettings;
  readonly affectedSlots: readonly RoutingSlotKey[];
}

export function useAiConnectionEditing(options: ConnectionEditingOptions) {
  const { t } = useI18n();
  const selectedId = shallowRef<string | null>();
  const activeConnectionId = shallowRef<string>();
  const dirty = shallowRef(false);
  const pendingDelete = shallowRef<PendingConnectionCascadeDelete>();
  const connectionRevisions = reactive<Record<string, number>>({});
  const mutation = useAiEditorMutation();
  const { busy, error } = mutation;
  const editing = computed(() => options.connections().find(({ id }) => id === selectedId.value));

  function openConnection(connectionId: string | null) {
    if (busy.value || (connectionId === null && !options.providersAvailable())) return;
    selectedId.value = connectionId;
    dirty.value = false;
    error.value = "";
  }

  function closeEditor() {
    selectedId.value = undefined;
    dirty.value = false;
    error.value = "";
  }

  const requestClose = useSettingsEditorLeave({
    pending: mutation.pending,
    dirty: () => dirty.value,
    confirmDiscard,
    close: closeEditor,
  });

  async function saveConnection(submission: AiConnectionSubmission) {
    if (busy.value) return;
    await mutation.run(async () => {
      const receipt = await saveAiConnection(submission.connection, submission.secret);
      connectionRevisions[submission.connection.id] =
        (connectionRevisions[submission.connection.id] ?? 0) + 1;
      if (receipt.status === "credential-failed") {
        error.value = `${t("settings.ai.connections.credentials.saveFailed")}: ${getErrorMessage(receipt.cause)}`;
        return false;
      }
      activeConnectionId.value = submission.connection.id;
      closeEditor();
      return true;
    });
  }

  async function toggleEnabled(connection: AiConnectionSettings, enabled: boolean) {
    if (busy.value) return;
    await mutation.run(async () => {
      await setAiConnectionEnabled(connection.id, enabled);
      return true;
    });
  }

  async function removeConnection(connection: AiConnectionSettings) {
    if (busy.value) return;
    const affectedSlots = routingSlotsUsingConnection(options.defaults(), connection.id);
    if (affectedSlots.length > 0) {
      pendingDelete.value = { connection, affectedSlots };
      return;
    }
    if (
      !(await confirmAction({
        title: t("common.delete"),
        description: t("settings.ai.connections.delete.title", { name: connection.name }),
        confirmLabel: t("common.delete"),
        danger: true,
      }))
    )
      return;
    await mutation.run(async () => {
      await removeAiConnection(connection.id, null);
      if (selectedId.value === connection.id) closeEditor();
      return true;
    });
  }

  async function confirmCascadeDelete(replacement: CascadeSlotReplacement) {
    const pending = pendingDelete.value;
    if (!pending || busy.value) return;
    await mutation.run(async () => {
      await removeAiConnection(pending.connection.id, replacement);
      if (selectedId.value === pending.connection.id) closeEditor();
      pendingDelete.value = undefined;
      return true;
    });
  }

  function confirmDiscard() {
    return confirmAction({
      title: t("settings.ai.editor.discard.title"),
      description: t("settings.ai.editor.discard.description"),
      confirmLabel: t("common.discardChanges"),
      danger: true,
    });
  }

  return {
    selectedId,
    activeConnectionId,
    dirty,
    busy,
    error,
    editing,
    pendingDelete,
    connectionRevisions,
    openConnection,
    requestClose,
    saveConnection,
    toggleEnabled,
    removeConnection,
    confirmCascadeDelete,
  };
}
