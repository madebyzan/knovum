import { computed, toValue, type MaybeRefOrGetter } from "vue";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { toast } from "../../../../shared/ui/toast";
import type { CanvasSelectionSnapshot } from "../../canvas/core/contracts/canvas-editor-port";
import { editorsWithinStructure } from "../../session/editor-resource-protection";
import { useSpaceStore } from "../../session/space-store";

export function useCanvasEditorProtection(
  selection: MaybeRefOrGetter<CanvasSelectionSnapshot>,
  roots: () => readonly string[],
) {
  const store = useSpaceStore();
  const tabs = computed(() =>
    editorsWithinStructure(store.editorTabs, store.activeSpaceId, store.editSnapshot, roots()),
  );
  return {
    tabs,
    canRemove: computed(() => toValue(selection).relationIds.length > 0 || tabs.value.length === 0),
    canTransfer: computed(() => tabs.value.length === 0),
    goToEditor: () => {
      const tab = tabs.value[0];
      if (tab) void store.activateTab(tab.id).catch((error: unknown) => toast.error(getErrorMessage(error)));
    },
  };
}
