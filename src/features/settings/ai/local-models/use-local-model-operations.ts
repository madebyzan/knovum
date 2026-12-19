import { computed, shallowRef, toValue, type MaybeRefOrGetter } from "vue";
import { useI18n } from "vue-i18n";

import { confirmAction } from "../../../../foundation/confirm-action/confirm-action";
import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { removeLocalModel, selectLocalModel } from "../../../../foundation/runtime/local-resources";
import { invalidateLocalResources } from "../../../../foundation/runtime/local-resources-query";
import {
  isResourcePreparationCancelled,
  startResourcePreparation,
} from "../../../../foundation/runtime/resource-preparation";
import type { LocalModelAvailability } from "../../../../shared/contracts/generated/ai/LocalModelAvailability";
import type { ResourcePreparationProgress } from "../../../../shared/contracts/generated/ai/ResourcePreparationProgress";

export function useLocalModelOperations(model: MaybeRefOrGetter<LocalModelAvailability>) {
  const { t } = useI18n();
  const preparation = shallowRef<ReturnType<typeof startResourcePreparation>>();
  const progress = shallowRef<ResourcePreparationProgress>();
  const operation = shallowRef<"select" | "remove">();
  const cancelling = shallowRef(false);
  const error = shallowRef<string>();
  const busy = computed(() => Boolean(operation.value || preparation.value));

  async function select() {
    if (busy.value) return;
    operation.value = "select";
    error.value = undefined;
    try {
      await selectLocalModel(toValue(model).id);
      await invalidateLocalResources();
    } catch (cause) {
      error.value = getErrorMessage(cause);
    } finally {
      operation.value = undefined;
    }
  }

  async function download() {
    if (busy.value) return;
    error.value = undefined;
    progress.value = undefined;
    try {
      const currentModel = toValue(model);
      const handle = startResourcePreparation(
        { kind: "model", model: currentModel.id },
        t("settings.ai.localModels.downloading", { name: currentModel.name }),
        (update) => {
          progress.value = update;
        },
      );
      preparation.value = handle;
      await handle.completion;
    } catch (cause) {
      if (!isResourcePreparationCancelled(cause)) error.value = getErrorMessage(cause);
    } finally {
      preparation.value = undefined;
      cancelling.value = false;
    }
  }

  async function cancel() {
    if (!preparation.value || cancelling.value) return;
    cancelling.value = true;
    error.value = undefined;
    try {
      await preparation.value.cancel();
    } catch (cause) {
      error.value = getErrorMessage(cause);
      cancelling.value = false;
    }
  }

  async function remove() {
    if (busy.value) return;
    operation.value = "remove";
    error.value = undefined;
    try {
      const currentModel = toValue(model);
      if (
        !(await confirmAction({
          title: t("settings.ai.localModels.remove.title", { name: currentModel.name }),
          description: t("settings.ai.localModels.remove.description"),
          confirmLabel: t("common.remove"),
        }))
      )
        return;
      await removeLocalModel(currentModel.id);
      await invalidateLocalResources();
    } catch (cause) {
      error.value = getErrorMessage(cause);
    } finally {
      operation.value = undefined;
    }
  }

  return { preparation, progress, operation, cancelling, error, busy, select, download, cancel, remove };
}
