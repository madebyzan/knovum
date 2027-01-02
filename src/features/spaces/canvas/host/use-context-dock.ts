import { inject } from "vue";

import {
  workspaceRightSidebarKey,
  type WorkspaceRightSidebarController,
} from "../../../../shared/contracts/workspace-right-sidebar";
import type { ConversationScope } from "../../model/conversations/conversation-scope";
import type { KnowledgePeekTarget } from "../../model/knowledge/knowledge-peek-target";
import type { AskSidebarOptions, OpenSourceOptions } from "../../session/right-sidebar-actions";
import { useRightSidebarTabStore } from "../../session/right-sidebar-tab-store";
import { useSpaceStore } from "../../session/space-store";

export function useContextDock() {
  const rightSidebar = inject(workspaceRightSidebarKey);
  if (!rightSidebar) throw new Error("Context dock requires the workspace right sidebar");
  return createContextDock(rightSidebar);
}

export function createContextDock(rightSidebar: WorkspaceRightSidebarController) {
  const store = useSpaceStore();
  const rightSidebarTabs = useRightSidebarTabStore();

  function openNodeInfo(nodeId: string) {
    store.openSourceReader({ nodeId, pane: "info" });
  }

  function openKnowledgeHealth() {
    store.openKnowledgeHealth();
  }

  function openAsk(scope?: ConversationScope, options: AskSidebarOptions = {}) {
    if (scope) {
      store.requestAsk(scope, options);
    } else {
      rightSidebarTabs.focusChatTab({
        conversationId: options.conversationId,
        restart: options.restart,
      });
    }
    rightSidebar.open();
  }

  function openPublish(nodeIds: readonly string[]) {
    const spaceId = store.activeSpaceId;
    if (!spaceId || nodeIds.length === 0) return;
    const title = nodeIds
      .map((id) => store.nodeById.get(id)?.data.title.trim())
      .find((candidate): candidate is string => Boolean(candidate));
    void store.openPublishTab(spaceId, nodeIds, title);
  }

  function openSource(target: KnowledgePeekTarget, options: OpenSourceOptions = {}) {
    store.openSource(target, options);
  }

  function closeDock() {
    rightSidebar.close();
  }

  return {
    openNodeInfo,
    openKnowledgeHealth,
    openAsk,
    openPublish,
    openSource,
    closeDock,
  };
}
