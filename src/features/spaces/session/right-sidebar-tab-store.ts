import { defineStore } from "pinia";
import { computed, shallowRef } from "vue";
import { z } from "zod";

import { readStorageItem, writeStorageItem } from "../../../foundation/storage/local-storage";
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

const STORAGE_KEY = "knovum:right-sidebar:space-tabs";
const MAX_STORED_SPACES = 24;

const persistedRightSidebarTabSchema: z.ZodType<RightSidebarTab> = z.discriminatedUnion("kind", [
  z.object({ id: z.string(), kind: z.literal("chat"), conversationId: z.string() }),
  z.object({ id: z.string(), kind: z.literal("browser"), browserTabId: z.string() }),
  z.object({ id: z.string(), kind: z.literal("new-tab") }),
]);

const persistedSpaceSnapshotSchema = z
  .object({
    tabs: z
      .array(z.unknown())
      .catch([])
      .transform((items) =>
        items.flatMap((item) => {
          const parsed = persistedRightSidebarTabSchema.safeParse(item);
          return parsed.success ? [parsed.data] : [];
        }),
      ),
    activeTabId: z.string().optional().catch(undefined),
  })
  .transform(({ tabs, activeTabId }): SpaceRightSidebarSnapshot => ({
    tabs,
    activeTabId: tabs.some((t) => t.id === activeTabId) ? activeTabId : tabs[0]?.id,
  }));

const persistedSnapshotsRecordSchema = z.record(z.string(), z.unknown());

function readPersistedSnapshots(): Map<string, SpaceRightSidebarSnapshot> {
  const map = new Map<string, SpaceRightSidebarSnapshot>();
  const raw = readStorageItem(STORAGE_KEY);
  if (!raw) return map;
  try {
    const record = persistedSnapshotsRecordSchema.safeParse(JSON.parse(raw));
    if (!record.success) return map;
    for (const [spaceId, value] of Object.entries(record.data)) {
      const snapshot = persistedSpaceSnapshotSchema.safeParse(value);
      if (snapshot.success) map.set(spaceId, snapshot.data);
    }
  } catch {
    return map;
  }
  return map;
}

function writePersistedSnapshots(snapshots: Map<string, SpaceRightSidebarSnapshot>): void {
  const entries = [...snapshots.entries()].slice(-MAX_STORED_SPACES);
  writeStorageItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
}

/**
 * Single source of truth for opened panels in the right sidebar, scoped and persisted per Space.
 */
export const useRightSidebarTabStore = defineStore("spaces-right-sidebar-tabs", () => {
  const snapshotsBySpace = readPersistedSnapshots();
  let currentSpaceId: string | undefined;

  const tabs = shallowRef<readonly RightSidebarTab[]>([]);
  const activeTabId = shallowRef<string>();
  const activeTab = computed(() => tabs.value.find(({ id }) => id === activeTabId.value));

  function persistCurrent(): void {
    if (!currentSpaceId) return;
    snapshotsBySpace.delete(currentSpaceId);
    snapshotsBySpace.set(currentSpaceId, { tabs: tabs.value, activeTabId: activeTabId.value });
    writePersistedSnapshots(snapshotsBySpace);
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
    rebindChatTab,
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
