import { inject } from "vue";

import { workspaceRightSidebarKey } from "../../../../shared/contracts/workspace-right-sidebar";
import {
  useRightSidebarTabStore,
  type CloseRightSidebarTabsResult,
} from "../../session/right-sidebar-tab-store";
import { useRightSidebarPanels, type RightSidebarPanelRegistry } from "./right-sidebar-panel-registry";

/**
 * Panel-agnostic coordination point for activating and closing right-sidebar tabs.
 * Individual panel lifecycles live on their registered panel definitions.
 */
export function useRightSidebarTabActions(registryOverride?: RightSidebarPanelRegistry) {
  const rightSidebar = inject(workspaceRightSidebarKey, undefined);
  const tabStore = useRightSidebarTabStore();
  const registry = registryOverride ?? useRightSidebarPanels();

  function syncActiveSelection(): void {
    const active = tabStore.activeTab;
    for (const panel of registry.panels) {
      if (panel.kind !== active?.kind) panel.onDeactivate?.();
    }
    if (active) registry.getPanel(active.kind)?.onActivate?.(active as never);
  }

  function finalizeClose(result: CloseRightSidebarTabsResult): void {
    for (const removed of result.removed) {
      void registry.getPanel(removed.kind)?.onClose?.(removed as never);
    }
    if (result.collapsed) {
      for (const panel of registry.panels) panel.onDeactivate?.();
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

  function closeOtherTabs(tabId: string): void {
    finalizeClose(tabStore.closeOtherTabs(tabId));
  }

  function closeTabsToRight(tabId: string): void {
    finalizeClose(tabStore.closeTabsToRight(tabId));
  }

  function openChatTab(conversationId = ""): void {
    tabStore.openChatTab(conversationId);
    syncActiveSelection();
  }

  function openNewTab(): void {
    tabStore.openNewTab();
    syncActiveSelection();
  }

  return {
    syncActiveSelection,
    activateTab,
    closeTab,
    closeOtherTabs,
    closeTabsToRight,
    openChatTab,
    openNewTab,
  };
}
