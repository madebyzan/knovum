import { computed, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import {
  defaultPurposesOfModel,
  routingSlotsUsingModel,
  type RoutingSlotKey,
} from "../../../../foundation/ai/ai-execution";
import type { AiModelSettings } from "../../../../foundation/ai/schema/model-settings";
import { confirmAction } from "../../../../foundation/confirm-action/confirm-action";
import { useSettingsEditorLeave } from "../../../../foundation/lifecycle/use-settings-editor-leave";
import type { AiConnectionSettings } from "../../../../shared/contracts/generated/ai/AiConnectionSettings";
import type { AiModelDefinition } from "../../../../shared/contracts/generated/ai/AiModelDefinition";
import type { TaskTarget } from "../../../../shared/contracts/generated/ai/TaskTarget";
import { removeAiConnectionModel, saveAiConnectionModel } from "../connection-settings";
import { useAiEditorMutation } from "../use-ai-editor-mutation";

interface ModelEditingOptions {
  connection: () => AiConnectionSettings;
  defaults: () => AiModelSettings["defaults"];
}

export interface PendingModelCascadeDelete {
  readonly model: AiModelDefinition;
  readonly affectedSlots: readonly RoutingSlotKey[];
}

export function useAiModelEditing(options: ModelEditingOptions) {
  const { t } = useI18n();
  const selected = shallowRef<string | null>();
  const dirty = shallowRef(false);
  const pendingDelete = shallowRef<PendingModelCascadeDelete>();
  const mutation = useAiEditorMutation();
  const { busy, error } = mutation;
  const editingModel = computed(() => options.connection().models.find(({ id }) => id === selected.value));

  function defaultPurposes(modelId: string) {
    return defaultPurposesOfModel(options.defaults(), options.connection().id, modelId);
  }

  function openModel(modelId?: string) {
    if (busy.value) return;
    selected.value = modelId ?? null;
    dirty.value = false;
    error.value = "";
  }

  function closeEditor() {
    selected.value = undefined;
    dirty.value = false;
    error.value = "";
  }

  const requestClose = useSettingsEditorLeave({
    pending: mutation.pending,
    dirty: () => dirty.value,
    confirmDiscard,
    close: closeEditor,
  });

  async function saveModel(model: AiModelDefinition) {
    if (busy.value) return;
    const connection = options.connection();
    if (
      connection.models.some(({ id, model: identifier }) => id !== model.id && identifier === model.model)
    ) {
      error.value = t("settings.ai.models.duplicateIdentifier");
      return;
    }
    await mutation.run(async () => {
      await saveAiConnectionModel(connection.id, model);
      closeEditor();
      return true;
    });
  }

  async function removeModel(model: AiModelDefinition) {
    const connection = options.connection();
    if (busy.value) return;
    const affectedSlots = routingSlotsUsingModel(options.defaults(), connection.id, model.id);
    if (affectedSlots.length > 0) {
      pendingDelete.value = { model, affectedSlots };
      return;
    }
    if (
      !(await confirmAction({
        title: t("common.delete"),
        description: t("settings.ai.models.delete.title", { name: model.name }),
        confirmLabel: t("common.delete"),
        danger: true,
      }))
    )
      return;
    await mutation.run(async () => {
      await removeAiConnectionModel(connection.id, model.id, null);
      return true;
    });
  }

  async function confirmCascadeDelete(replacement: TaskTarget | null) {
    const pending = pendingDelete.value;
    if (!pending || busy.value) return;
    const connection = options.connection();
    await mutation.run(async () => {
      await removeAiConnectionModel(connection.id, pending.model.id, replacement);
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
    selected,
    dirty,
    busy,
    error,
    editingModel,
    pendingDelete,
    defaultPurposes,
    openModel,
    requestClose,
    saveModel,
    removeModel,
    confirmCascadeDelete,
  };
}
