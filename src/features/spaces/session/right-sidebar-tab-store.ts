import { defineStore } from "pinia";
import { computed, shallowRef } from "vue";

import {
  createRightSidebarBrowserTab,
  createRightSidebarChatTab,
  createRightSidebarNewTab,
  findRightSidebarBrowserTab,
  findRightSidebarChatTab,
  findRightSidebarNewTab,
  nextRightSidebarTabId,
  rightSidebarTabInsertionIndex,
  type RightSidebarTab,
} from "./right-sidebar-tab";

export interface CloseRightSidebarTabsResult {
  readonly removed: readonly RightSidebarTab[];
  readonly collapsed: boolean;
}

interface SpaceRightSidebarSnapshot {
  readonly tabs: readonly RightSidebarTab[];
  readonly activeTabId: string | undefined;
}

/**
 * Single source of truth for opened panels in the right sidebar, scoped per Space.
 * Mirrors the workbench tab state contract so chat, browser, and future panel kinds
 * share uniform opening, activation, and closing semantics.
 */
export const useRightSidebarTabStore = defineStore("spaces-right-sidebar-tabs", () => {
  const snapshotsBySpace = new Map<string, SpaceRightSidebarSnapshot>();
  let currentSpaceId: string | undefined;

  const tabs = shallowRef<readonly RightSidebarTab[]>([]);
  const activeTabId = shallowRef<string>();
  const activeTab = computed(() => tabs.value.find(({ id }) => id === activeTabId.value));

  function activateSpace(spaceId: string | undefined): void {
    if (!spaceId || spaceId === currentSpaceId) return;
    if (currentSpaceId) {
      snapshotsBySpace.set(currentSpaceId, { tabs: tabs.value, activeTabId: activeTabId.value });
    }
    currentSpaceId = spaceId;
    const restored = snapshotsBySpace.get(spaceId);
    tabs.value = restored?.tabs ?? [];
    activeTabId.value = restored?.activeTabId;
  }

  function insertTab(
    tab: RightSidebarTab,
    index = rightSidebarTabInsertionIndex(tabs.value, activeTabId.value),
  ) {
    const next = [...tabs.value];
    next.splice(Math.min(index, next.length), 0, tab);
    tabs.value = next;
    activeTabId.value = tab.id;
    return tab;
  }

  function replaceTab(tabId: string, replacement: RightSidebarTab): RightSidebarTab {
    const index = tabs.value.findIndex(({ id }) => id === tabId);
    if (index < 0) return insertTab(replacement);
    const next = [...tabs.value];
    next.splice(index, 1, replacement);
    tabs.value = next;
    if (activeTabId.value === tabId) activeTabId.value = replacement.id;
    return replacement;
  }

  function ensureInitialTab(conversationId = ""): RightSidebarTab {
    const current = activeTab.value;
    if (current) return current;
    const first = tabs.value[0];
    if (first) {
      activeTabId.value = first.id;
      return first;
    }
    return insertTab(createRightSidebarChatTab(conversationId), 0);
  }

  function activateTab(tabId: string): boolean {
    if (!tabs.value.some(({ id }) => id === tabId)) return false;
    activeTabId.value = tabId;
    return true;
  }

  function openChatTab(conversationId = ""): RightSidebarTab {
    const existing = findRightSidebarChatTab(tabs.value, conversationId);
    if (existing) {
      activeTabId.value = existing.id;
      return existing;
    }
    const newTab = activeTab.value?.kind === "new-tab" ? activeTab.value : undefined;
    const chatTab = createRightSidebarChatTab(conversationId);
    return newTab ? replaceTab(newTab.id, chatTab) : insertTab(chatTab);
  }

  function rebindChatTab(tabId: string, conversationId: string): void {
    const existing = findRightSidebarChatTab(tabs.value, conversationId);
    if (existing && existing.id !== tabId) {
      closeTabs([tabId]);
      activeTabId.value = existing.id;
      return;
    }
    const index = tabs.value.findIndex((tab) => tab.id === tabId && tab.kind === "chat");
    if (index < 0) return;
    const next = [...tabs.value];
    next[index] = { id: tabId, kind: "chat", conversationId };
    tabs.value = next;
  }

  function openBrowserTab(browserTabId: string): RightSidebarTab {
    const existing = findRightSidebarBrowserTab(tabs.value, browserTabId);
    if (existing) {
      activeTabId.value = existing.id;
      return existing;
    }
    const newTab = activeTab.value?.kind === "new-tab" ? activeTab.value : undefined;
    const browserTab = createRightSidebarBrowserTab(browserTabId);
    return newTab ? replaceTab(newTab.id, browserTab) : insertTab(browserTab);
  }

  function openNewTab(): RightSidebarTab {
    const existing = findRightSidebarNewTab(tabs.value);
    if (existing) {
      activeTabId.value = existing.id;
      return existing;
    }
    return insertTab(createRightSidebarNewTab());
  }

  function closeTabs(closingIds: readonly string[]): CloseRightSidebarTabsResult {
    const closing = new Set(closingIds);
    const removed = tabs.value.filter(({ id }) => closing.has(id));
    if (removed.length === 0) return { removed, collapsed: tabs.value.length === 0 };
    const nextActiveId = nextRightSidebarTabId(tabs.value, closing, activeTabId.value);
    tabs.value = tabs.value.filter(({ id }) => !closing.has(id));
    activeTabId.value = nextActiveId;
    return { removed, collapsed: tabs.value.length === 0 };
  }

  function closeTab(tabId: string): CloseRightSidebarTabsResult {
    return closeTabs([tabId]);
  }

  function closeOtherTabs(tabId: string): CloseRightSidebarTabsResult {
    return closeTabs(tabs.value.filter(({ id }) => id !== tabId).map(({ id }) => id));
  }

  function closeTabsToRight(tabId: string): CloseRightSidebarTabsResult {
    const index = tabs.value.findIndex(({ id }) => id === tabId);
    if (index < 0) return { removed: [], collapsed: tabs.value.length === 0 };
    return closeTabs(tabs.value.slice(index + 1).map(({ id }) => id));
  }

  return {
    tabs,
    activeTabId,
    activeTab,
    activateSpace,
    ensureInitialTab,
    activateTab,
    openChatTab,
    rebindChatTab,
    openBrowserTab,
    openNewTab,
    closeTabs,
    closeTab,
    closeOtherTabs,
    closeTabsToRight,
  };
});
