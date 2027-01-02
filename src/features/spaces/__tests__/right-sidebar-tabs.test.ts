import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";

import {
  createRightSidebarBrowserTab,
  createRightSidebarChatTab,
  createRightSidebarNewTab,
  findRightSidebarBrowserTab,
  findRightSidebarChatTab,
  findRightSidebarNewTab,
  nextRightSidebarTabId,
  rightSidebarTabInsertionIndex,
} from "../session/right-sidebar-tab";
import { useRightSidebarTabStore } from "../session/right-sidebar-tab-store";

describe("right sidebar tab helpers", () => {
  it("inserts new tabs immediately right of the active tab", () => {
    const first = createRightSidebarChatTab("conv-1");
    const second = createRightSidebarBrowserTab("web-1");
    const tabs = [first, second];

    expect(rightSidebarTabInsertionIndex(tabs, first.id)).toBe(1);
    expect(rightSidebarTabInsertionIndex(tabs, second.id)).toBe(2);
    expect(rightSidebarTabInsertionIndex(tabs, undefined)).toBe(2);
  });

  it("finds existing tabs by kind-specific identity", () => {
    const chat = createRightSidebarChatTab("conv-1");
    const browser = createRightSidebarBrowserTab("web-1");
    const launcher = createRightSidebarNewTab();
    const tabs = [chat, browser, launcher];

    expect(findRightSidebarChatTab(tabs, "conv-1")?.id).toBe(chat.id);
    expect(findRightSidebarChatTab(tabs, "conv-2")).toBeUndefined();
    expect(findRightSidebarBrowserTab(tabs, "web-1")?.id).toBe(browser.id);
    expect(findRightSidebarBrowserTab(tabs, "web-2")).toBeUndefined();
    expect(findRightSidebarNewTab(tabs)?.id).toBe(launcher.id);
  });

  it("selects the right neighbour when closing the active tab, then left, then undefined", () => {
    const a = createRightSidebarChatTab("conv-a");
    const b = createRightSidebarBrowserTab("web-b");
    const c = createRightSidebarChatTab("conv-c");
    const tabs = [a, b, c];

    expect(nextRightSidebarTabId(tabs, new Set([b.id]), b.id)).toBe(c.id);
    expect(nextRightSidebarTabId(tabs, new Set([c.id]), c.id)).toBe(b.id);
    expect(nextRightSidebarTabId(tabs, new Set([a.id, b.id, c.id]), a.id)).toBeUndefined();
    expect(nextRightSidebarTabId(tabs, new Set([c.id]), a.id)).toBe(a.id);
  });
});

describe("useRightSidebarTabStore.focusChatTab", () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
  });

  it("switches from a new-tab or browser tab to an existing conversation tab without creating duplicates", () => {
    const store = useRightSidebarTabStore();
    store.activateSpace("space-1");
    const chat = store.openChatTab("conv-1");
    const launcher = store.openNewTab();
    expect(store.activeTab?.id).toBe(launcher.id);

    const focused = store.focusChatTab({ fallbackConversationId: "conv-1" });
    expect(focused.id).toBe(chat.id);
    expect(store.activeTab?.id).toBe(chat.id);
    expect(store.tabs).toHaveLength(2);

    const browser = store.openBrowserTab("web-1");
    expect(store.activeTab?.id).toBe(browser.id);
    store.focusChatTab();
    expect(store.activeTab?.id).toBe(chat.id);
  });

  it("replaces an active new-tab when no conversation tab exists and opens explicit targets cleanly", () => {
    const store = useRightSidebarTabStore();
    store.activateSpace("space-2");
    store.openNewTab();

    const opened = store.focusChatTab();
    expect(opened.kind).toBe("chat");
    expect(store.tabs).toHaveLength(1);
    expect(store.activeTab?.id).toBe(opened.id);

    const specific = store.focusChatTab({ conversationId: "conv-9" });
    expect(specific).toMatchObject({ kind: "chat", conversationId: "conv-9" });
    expect(store.activeTab?.id).toBe(specific.id);

    const restarted = store.focusChatTab({ restart: true });
    expect(restarted).toMatchObject({ kind: "chat", conversationId: "" });
    expect(store.activeTab?.id).toBe(restarted.id);
  });

  it("scrubs deleted conversation references from active and cached tabs without leaving ghost IDs", () => {
    const store = useRightSidebarTabStore();
    store.activateSpace("space-1");
    const chatA = store.openChatTab("conv-deleted");
    store.activateSpace("space-2");
    store.openChatTab("");
    const duplicate = store.openChatTab("conv-deleted");
    expect(store.activeTab?.id).toBe(duplicate.id);

    store.forgetConversation("conv-deleted");
    expect(store.tabs).toHaveLength(1);
    expect(store.activeTab).toMatchObject({ kind: "chat", conversationId: "" });

    store.activateSpace("space-1");
    expect(store.tabs).toHaveLength(1);
    expect(store.tabs[0]).toEqual({ id: chatA.id, kind: "chat", conversationId: "" });
  });
});
