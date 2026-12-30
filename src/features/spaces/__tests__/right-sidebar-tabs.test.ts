import { describe, expect, it } from "vitest";

import {
  createRightSidebarBrowserTab,
  createRightSidebarChatTab,
  createRightSidebarNewTab,
  findRightSidebarBrowserTab,
  findRightSidebarChatTab,
  findRightSidebarNewTab,
  nextRightSidebarTabId,
  rightSidebarTabInsertionIndex,
} from "../workspace/right-sidebar-tab";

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
