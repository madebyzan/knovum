import { watch } from "vue";

import { getErrorMessage } from "../../../foundation/errors/error-format";
import { i18n } from "../../../foundation/i18n/instance";
import { toast } from "../../../shared/ui/toast";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import { resolveEditorSessionAdapter } from "./editor-sessions";
import type { SpaceState } from "./session-state";
import type { SpaceEditorTab } from "./workbench-tab";

export function useEditorSessionProjection(state: SpaceState, closeTab: (tabId: string) => Promise<void>) {
  function synchronize(tab: SpaceEditorTab, node: SpaceCanvasNode | undefined) {
    const adapter = resolveEditorSessionAdapter(tab.kind);
    const before = adapter.snapshot(tab.id);
    if (!before) throw new Error("Editor session is unavailable");
    adapter.synchronize(tab.id, node);
    const after = adapter.snapshot(tab.id);
    if (!after) throw new Error("Editor session is unavailable");
    if (after.error && after.error !== before.error)
      toast.error(i18n.global.t(`spaces.editor.tabs.${after.error}`));
    if (after.error === "missing" && !after.dirty)
      void closeTab(tab.id).catch((caught: unknown) => toast.error(getErrorMessage(caught)));
  }
  const savingStates = () =>
    state.editorTabs.value.map((tab) => {
      const snapshot = resolveEditorSessionAdapter(tab.kind).snapshot(tab.id);
      if (!snapshot) throw new Error("Editor session is unavailable");
      return snapshot.saving;
    });
  watch([state.nodes, state.activeSpaceId, savingStates], ([nodes, spaceId]) => {
    for (const tab of state.editorTabs.value) {
      if (tab.spaceId === spaceId)
        synchronize(
          tab,
          nodes.find(({ id }) => id === tab.nodeId),
        );
    }
  });
}
