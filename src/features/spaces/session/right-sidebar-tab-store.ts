import { defineStore } from "pinia";
import { computed, shallowRef } from "vue";

import {
  createRightSidebarBrowserTab,
  createRightSidebarChatTab,
  createRightSidebarNewTab,
  findPreferredRightSidebarChatTab,
  findRightSidebarBrowserTab,
  findRightSidebarChatTab,
  findRightSidebarNewTab,
  nextRightSidebarTabId,
  rightSidebarTabInsertionIndex,
  type RightSidebarTab,
} from "./right-sidebar-tab";
import {
  readRightSidebarSnapshots,
  writeRightSidebarSnapshots,
  type SpaceRightSidebarSnapshot,
} from "./right-sidebar-tab-storage";

export interface CloseRightSidebarTabsResult {
  readonly removed: readonly RightSidebarTab[];
  readonly collapsed: boolean;
}

function scrubConversationFromSnapshot(
  snapshot: SpaceRightSidebarSnapshot,
  conversationId: string,
): SpaceRightSidebarSnapshot {
  if (!snapshot.tabs.some((tab) => tab.kind === "chat" && tab.conversationId === conversationId)) {
    return snapshot;
  }
  const existingEmpty = findRightSidebarChatTab(snapshot.tabs, "");
  let nextActiveId = snapshot.activeTabId;
  const nextTabs: RightSidebarTab[] = [];
  for (const tab of snapshot.tabs) {
    if (tab.kind === "chat" && tab.conversationId === conversationId) {
      if (existingEmpty) {
        if (nextActiveId === tab.id) nextActiveId = existingEmpty.id;
        continue;
      }
      nextTabs.push({ id: tab.id, kind: "chat", conversationId: "" });
      continue;
    }
    nextTabs.push(tab);
  }
  return {
    tabs: nextTabs,
    activeTabId: nextTabs.some((tab) => tab.id === nextActiveId) ? nextActiveId : nextTabs[0]?.id,
  };
}

/**
 * Single source of truth for opened panels in the right sidebar, scoped and persisted per Space.
 */
export const useRightSidebarTabStore = defineStore("spaces-right-sidebar-tabs", () => {
  const snapshotsBySpace = readRightSidebarSnapshots();
  let currentSpaceId: string | undefined;

  const tabs = shallowRef<readonly RightSidebarTab[]>([]);
  const activeTabId = shallowRef<string>();
  const activeTab = computed(() => tabs.value.find(({ id }) => id === activeTabId.value));

  function persistCurrent(): void {
    if (!currentSpaceId) return;
    snapshotsBySpace.delete(currentSpaceId);
    snapshotsBySpace.set(currentSpaceId, { tabs: tabs.value, activeTabId: activeTabId.value });
    writeRightSidebarSnapshots(snapshotsBySpace);
  }

  function activateSpace(spaceId: string | undefined): void {
    if (!spaceId || spaceId === currentSpaceId) return;
    if (currentSpaceId) persistCurrent();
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
    persistCurrent();
    return tab;
  }

  function replaceTab(tabId: string, replacement: RightSidebarTab): RightSidebarTab {
    const index = tabs.value.findIndex(({ id }) => id === tabId);
    if (index < 0) return insertTab(replacement);
    const next = [...tabs.value];
    next.splice(index, 1, replacement);
    tabs.value = next;
    if (activeTabId.value === tabId) activeTabId.value = replacement.id;
    persistCurrent();
    return replacement;
  }

  function ensureInitialTab(conversationId = ""): RightSidebarTab {
    const current = activeTab.value;
    if (current) return current;
    const first = tabs.value[0];
    if (first) {
      activeTabId.value = first.id;
      persistCurrent();
      return first;
    }
    return insertTab(createRightSidebarChatTab(conversationId), 0);
  }

  function activateTab(tabId: string): boolean {
    if (!tabs.value.some(({ id }) => id === tabId)) return false;
    activeTabId.value = tabId;
    persistCurrent();
    return true;
  }

  function openChatTab(conversationId = ""): RightSidebarTab {
    const existing = findRightSidebarChatTab(tabs.value, conversationId);
    if (existing) {
      activeTabId.value = existing.id;
      persistCurrent();
      return existing;
    }
    const newTab = activeTab.value?.kind === "new-tab" ? activeTab.value : undefined;
    const chatTab = createRightSidebarChatTab(conversationId);
    return newTab ? replaceTab(newTab.id, chatTab) : insertTab(chatTab);
  }

  function focusChatTab(
    options: {
      conversationId?: string | undefined;
      restart?: boolean | undefined;
      fallbackConversationId?: string | undefined;
    } = {},
  ): RightSidebarTab {
    if (options.conversationId) return openChatTab(options.conversationId);
    if (options.restart) return openChatTab("");
    if (activeTab.value?.kind === "chat") return activeTab.value;
    const existing = findPreferredRightSidebarChatTab(tabs.value, options.fallbackConversationId);
    if (existing) {
      activeTabId.value = existing.id;
      persistCurrent();
      return existing;
    }
    return openChatTab(options.fallbackConversationId ?? "");
  }

  function rebindChatTab(tabId: string, conversationId: string): void {
    const existing = findRightSidebarChatTab(tabs.value, conversationId);
    if (existing && existing.id !== tabId) {
      closeTabs([tabId]);
      activeTabId.value = existing.id;
      persistCurrent();
      return;
    }
    const index = tabs.value.findIndex((tab) => tab.id === tabId && tab.kind === "chat");
    if (index < 0) return;
    const next = [...tabs.value];
    next[index] = { id: tabId, kind: "chat", conversationId };
    tabs.value = next;
    persistCurrent();
  }

  /** Rebinds any chat tab pointing to a deleted/unavailable conversation back to an unsent tab. */
  function forgetConversation(conversationId: string): void {
    if (!conversationId) return;
    let persistedDirty = false;
    for (const [spaceId, snapshot] of snapshotsBySpace.entries()) {
      const cleaned = scrubConversationFromSnapshot(snapshot, conversationId);
      if (cleaned !== snapshot) {
        snapshotsBySpace.set(spaceId, cleaned);
        persistedDirty = true;
      }
    }
    const liveCleaned = scrubConversationFromSnapshot(
      { tabs: tabs.value, activeTabId: activeTabId.value },
      conversationId,
    );
    if (liveCleaned.tabs !== tabs.value || liveCleaned.activeTabId !== activeTabId.value) {
      tabs.value = liveCleaned.tabs;
      activeTabId.value = liveCleaned.activeTabId;
      if (currentSpaceId) snapshotsBySpace.set(currentSpaceId, liveCleaned);
      persistedDirty = true;
    }
    if (persistedDirty) writeRightSidebarSnapshots(snapshotsBySpace);
  }

  function openBrowserTab(browserTabId: string): RightSidebarTab {
    const existing = findRightSidebarBrowserTab(tabs.value, browserTabId);
    if (existing) {
      activeTabId.value = existing.id;
      persistCurrent();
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
      persistCurrent();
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
    persistCurrent();
    return { removed, collapsed: tabs.value.length === 0 };
  }

  return {
    tabs,
    activeTabId,
    activeTab,
    activateSpace,
    ensureInitialTab,
    activateTab,
    openChatTab,
    focusChatTab,
    rebindChatTab,
    forgetConversation,
    openBrowserTab,
    openNewTab,
    closeTabs,
    closeTab: (tabId: string) => closeTabs([tabId]),
    closeOtherTabs: (tabId: string) =>
      closeTabs(tabs.value.filter(({ id }) => id !== tabId).map(({ id }) => id)),
    closeTabsToRight: (tabId: string) => {
      const index = tabs.value.findIndex(({ id }) => id === tabId);
      return index < 0
        ? { removed: [], collapsed: tabs.value.length === 0 }
        : closeTabs(tabs.value.slice(index + 1).map(({ id }) => id));
    },
  };
});
