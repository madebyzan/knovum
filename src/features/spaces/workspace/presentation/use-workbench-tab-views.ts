import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { useDocumentSessionStore } from "../../document-editing/document-session-store";
import { isEditorTabLoading } from "../../session/editor-tab-loading";
import { useSpaceStore } from "../../session/space-store";
import {
  isSpaceEditorTab,
  isSpacePublishTab,
  type SpaceEditorTab,
  type SpacePublishTab,
  type SpaceWorkbenchTab,
} from "../../session/workbench-tab";

export interface WorkbenchTabView {
  readonly id: string;
  readonly kind: SpaceWorkbenchTab["kind"];
  readonly spaceId: string;
  readonly title: string;
  readonly active: boolean;
  readonly loading: boolean;
  readonly canClose: boolean;
}

/**
 * Projects the workbench tab list into the titles and affordances the strip renders. A tab carries no
 * save state: every editor stores its work by itself and reports that in its own header.
 */
export function useWorkbenchTabViews() {
  const store = useSpaceStore();
  const documents = useDocumentSessionStore();
  const { t } = useI18n();

  function documentTitle(tabId: string) {
    const document = documents.sessions.get(tabId);
    if (!document) return "";
    const explicit = (document.state.title.value || document.node.value.data.title).trim();
    if (explicit) return explicit;
    return document.node.value.data.kind === "note"
      ? t("spaces.editor.note.new")
      : t("spaces.editor.markdown.untitled");
  }

  function editorTitle(tab: SpaceEditorTab) {
    return documentTitle(tab.id);
  }

  function publishTitle(tab: SpacePublishTab) {
    const explicit = tab.title?.trim();
    if (explicit) return explicit;
    const firstId = tab.nodeIds[0];
    const fromNode = firstId ? store.nodeById.get(firstId)?.data.title?.trim() : "";
    return fromNode || t("spaces.publishing.actionLabel");
  }

  function spaceTitle(spaceId: string) {
    const draft = store.draftSpace;
    if (draft?.id === spaceId) return draft.title;
    const space = store.spaces.find((candidate) => candidate.id === spaceId);
    if (!space) throw new Error(`Workbench tab references an unavailable space: ${spaceId}`);
    return space.kind === "inbox" ? t("spaces.space.inbox") : space.title;
  }

  function resolveTitle(tab: SpaceWorkbenchTab) {
    if (isSpaceEditorTab(tab)) return editorTitle(tab);
    if (isSpacePublishTab(tab)) return publishTitle(tab);
    return spaceTitle(tab.spaceId);
  }

  return computed<readonly WorkbenchTabView[]>(() => {
    const workbenchVisible = store.surface.kind !== "library" && store.surface.kind !== "publishing";
    return store.tabs.map((tab) => {
      const active = workbenchVisible && store.activeTabId === tab.id;
      return {
        id: tab.id,
        kind: tab.kind,
        spaceId: tab.spaceId,
        title: resolveTitle(tab),
        active,
        loading:
          active && (isSpaceEditorTab(tab) ? isEditorTabLoading(tab.id) || store.loading : store.loading),
        canClose: tab.id !== store.permanentTabId,
      };
    });
  });
}
