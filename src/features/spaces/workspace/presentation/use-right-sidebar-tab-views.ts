import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import { useSpaceBrowser, type SpaceBrowserTab } from "../../browser/use-space-browser";
import { useConversationSessionStore } from "../../conversations/conversation-session-store";
import { resolvePlatformIdFromUrl } from "../../publishing/destinations/catalog";
import type { RightSidebarTab } from "../../session/right-sidebar-tab";
import { useRightSidebarTabStore } from "../../session/right-sidebar-tab-store";

export interface RightSidebarTabView {
  readonly id: string;
  readonly kind: RightSidebarTab["kind"];
  readonly title: string;
  readonly active: boolean;
  readonly conversationId?: string | undefined;
  readonly browserTabId?: string | undefined;
  readonly faviconUrl?: string | undefined;
  readonly platformId?: SocialPlatformId | undefined;
  readonly loading?: boolean | undefined;
}

function toChatTabView(
  tab: Extract<RightSidebarTab, { kind: "chat" }>,
  active: boolean,
  title: string | undefined,
  fallbackTitle: string,
): RightSidebarTabView {
  return {
    id: tab.id,
    kind: "chat",
    title: title || fallbackTitle,
    active,
    conversationId: tab.conversationId,
  };
}

function toBrowserTabView(
  tab: Extract<RightSidebarTab, { kind: "browser" }>,
  active: boolean,
  browserTab: SpaceBrowserTab | undefined,
  fallbackTitle: string,
): RightSidebarTabView {
  return {
    id: tab.id,
    kind: "browser",
    title: browserTab?.title || fallbackTitle,
    active,
    browserTabId: tab.browserTabId,
    faviconUrl: browserTab?.faviconUrl,
    platformId: browserTab ? resolvePlatformIdFromUrl(browserTab.url) : undefined,
    loading: Boolean(browserTab?.loading),
  };
}

export function useRightSidebarTabViews() {
  const { t } = useI18n();
  const tabStore = useRightSidebarTabStore();
  const session = useConversationSessionStore();
  const browser = useSpaceBrowser();

  return computed<readonly RightSidebarTabView[]>(() => {
    const conversationById = new Map(session.conversations.map((item) => [item.id, item]));
    const browserById = new Map(browser.tabs.value.map((item) => [item.id, item]));
    const defaultChatTitle = t("spaces.conversation.title");
    const defaultBrowserTitle = t("spaces.browser.newTab");

    return tabStore.tabs.map((tab): RightSidebarTabView => {
      const active = tab.id === tabStore.activeTabId;
      if (tab.kind === "chat") {
        const conversation = tab.conversationId ? conversationById.get(tab.conversationId) : undefined;
        return toChatTabView(tab, active, conversation?.title, defaultChatTitle);
      }
      if (tab.kind === "browser") {
        return toBrowserTabView(tab, active, browserById.get(tab.browserTabId), defaultBrowserTitle);
      }
      return { id: tab.id, kind: "new-tab", title: defaultBrowserTitle, active };
    });
  });
}
