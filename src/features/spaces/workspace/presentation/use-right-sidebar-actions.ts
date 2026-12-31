import { inject } from "vue";

import { workspaceRightSidebarKey } from "../../../../shared/contracts/workspace-right-sidebar";
import { useConversationSessionStore } from "../../conversations/conversation-session-store";
import { usePublishBrowser } from "../../publishing/use-publish-browser";
import {
  useRightSidebarTabStore,
  type CloseRightSidebarTabsResult,
} from "../../session/right-sidebar-tab-store";

/**
 * Single coordination point for activating and closing right-sidebar tabs across
 * chat and embedded browser panes (eliminates duplicated sync/close logic).
 */
export function useRightSidebarActions() {
  const rightSidebar = inject(workspaceRightSidebarKey, undefined);
  const tabStore = useRightSidebarTabStore();
  const session = useConversationSessionStore();
  const browser = usePublishBrowser();

  function syncActiveSelection(): void {
    const active = tabStore.activeTab;
    if (!active) {
      browser.activeTabId.value = null;
      return;
    }
    if (active.kind === "browser") {
      browser.activeTabId.value = active.browserTabId;
      return;
    }
    if (active.kind === "new-tab") {
      browser.activeTabId.value = null;
      return;
    }
    browser.activeTabId.value = null;
    if (active.conversationId !== (session.selectedConversationId ?? "")) {
      void session.selectConversation(active.conversationId);
    }
  }

  function finalizeClose(result: CloseRightSidebarTabsResult): void {
    for (const removed of result.removed) {
      if (removed.kind === "browser") void browser.closeTab(removed.browserTabId);
    }
    if (result.collapsed) {
      browser.activeTabId.value = null;
      rightSidebar?.close();
      return;
    }
    syncActiveSelection();
  }

  function activateTab(tabId: string): void {
    if (!tabStore.activateTab(tabId)) return;
    syncActiveSelection();
  }

  function closeTab(tabId: string): void {
    finalizeClose(tabStore.closeTab(tabId));
  }

  function closeActiveTab(): void {
    const active = tabStore.activeTab;
    if (active) closeTab(active.id);
  }

  function closeOtherTabs(tabId: string): void {
    finalizeClose(tabStore.closeOtherTabs(tabId));
  }

  function closeTabsToRight(tabId: string): void {
    finalizeClose(tabStore.closeTabsToRight(tabId));
  }

  function openNewTab(): void {
    browser.activeTabId.value = null;
    tabStore.openNewTab();
  }

  return {
    syncActiveSelection,
    activateTab,
    closeTab,
    closeActiveTab,
    closeOtherTabs,
    closeTabsToRight,
    openNewTab,
  };
}
