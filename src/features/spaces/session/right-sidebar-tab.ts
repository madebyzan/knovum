export interface RightSidebarChatTab {
  readonly id: string;
  readonly kind: "chat";
  /** Empty string represents an unsent new-conversation tab. */
  readonly conversationId: string;
}

export interface RightSidebarBrowserTab {
  readonly id: string;
  readonly kind: "browser";
  readonly browserTabId: string;
}

export interface RightSidebarNewTab {
  readonly id: string;
  readonly kind: "new-tab";
}

/**
 * One opened panel in the right sidebar.
 * Future panel kinds extend this discriminated union without changing strip or menu contracts.
 */
export type RightSidebarTab = RightSidebarChatTab | RightSidebarBrowserTab | RightSidebarNewTab;

function isRightSidebarChatTab(tab: RightSidebarTab): tab is RightSidebarChatTab {
  return tab.kind === "chat";
}

function isRightSidebarBrowserTab(tab: RightSidebarTab): tab is RightSidebarBrowserTab {
  return tab.kind === "browser";
}

function isRightSidebarNewTab(tab: RightSidebarTab): tab is RightSidebarNewTab {
  return tab.kind === "new-tab";
}

export function createRightSidebarChatTab(conversationId = ""): RightSidebarChatTab {
  return { id: crypto.randomUUID(), kind: "chat", conversationId };
}

export function createRightSidebarBrowserTab(browserTabId: string): RightSidebarBrowserTab {
  return { id: crypto.randomUUID(), kind: "browser", browserTabId };
}

export function createRightSidebarNewTab(): RightSidebarNewTab {
  return { id: crypto.randomUUID(), kind: "new-tab" };
}

export function findRightSidebarChatTab(
  tabs: readonly RightSidebarTab[],
  conversationId: string,
): RightSidebarChatTab | undefined {
  return tabs.find(
    (tab): tab is RightSidebarChatTab => isRightSidebarChatTab(tab) && tab.conversationId === conversationId,
  );
}

export function findPreferredRightSidebarChatTab(
  tabs: readonly RightSidebarTab[],
  preferredConversationId?: string,
): RightSidebarChatTab | undefined {
  if (preferredConversationId) {
    const preferred = findRightSidebarChatTab(tabs, preferredConversationId);
    if (preferred) return preferred;
  }
  return tabs.find(isRightSidebarChatTab);
}

export function findRightSidebarBrowserTab(
  tabs: readonly RightSidebarTab[],
  browserTabId: string,
): RightSidebarBrowserTab | undefined {
  return tabs.find(
    (tab): tab is RightSidebarBrowserTab =>
      isRightSidebarBrowserTab(tab) && tab.browserTabId === browserTabId,
  );
}

export function findRightSidebarNewTab(tabs: readonly RightSidebarTab[]): RightSidebarNewTab | undefined {
  return tabs.find(isRightSidebarNewTab);
}

/** New tabs open directly right of the active tab; existing order is never rearranged. */
export function rightSidebarTabInsertionIndex(
  tabs: readonly RightSidebarTab[],
  activeTabId: string | undefined,
): number {
  const index = tabs.findIndex(({ id }) => id === activeTabId);
  return index < 0 ? tabs.length : index + 1;
}

/** Closing the active tab moves to its right neighbour, otherwise to its left one. */
export function nextRightSidebarTabId(
  tabs: readonly RightSidebarTab[],
  closing: ReadonlySet<string>,
  activeTabId: string | undefined,
): string | undefined {
  if (!activeTabId || !closing.has(activeTabId)) return activeTabId;
  const index = tabs.findIndex(({ id }) => id === activeTabId);
  return (
    tabs.slice(index + 1).find(({ id }) => !closing.has(id))?.id ??
    tabs.slice(0, index).findLast(({ id }) => !closing.has(id))?.id
  );
}
