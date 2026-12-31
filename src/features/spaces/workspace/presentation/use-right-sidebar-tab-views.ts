import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import { useConversationSessionStore } from "../../conversations/conversation-session-store";
import { usePublishBrowser } from "../../publishing/use-publish-browser";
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

export function useRightSidebarTabViews() {
  const { t } = useI18n();
  const tabStore = useRightSidebarTabStore();
  const session = useConversationSessionStore();
  const browser = usePublishBrowser();

  return computed<readonly RightSidebarTabView[]>(() => {
    const conversationById = new Map(session.conversations.map((item) => [item.id, item]));
    const browserById = new Map(browser.tabs.value.map((item) => [item.id, item]));

    return tabStore.tabs.map((tab): RightSidebarTabView => {
      const active = tab.id === tabStore.activeTabId;
      if (tab.kind === "chat") {
        const conversation = tab.conversationId ? conversationById.get(tab.conversationId) : undefined;
        return {
          id: tab.id,
          kind: "chat",
          title: conversation?.title || t("spaces.conversation.title"),
          active,
          conversationId: tab.conversationId,
        };
      }
      if (tab.kind === "browser") {
        const browserTab = browserById.get(tab.browserTabId);
        return {
          id: tab.id,
          kind: "browser",
          title: browserTab?.title || t("spaces.publishing.browser.newTab"),
          active,
          browserTabId: tab.browserTabId,
          faviconUrl: browserTab?.faviconUrl,
          platformId: browserTab?.platformId,
          loading: Boolean(browserTab?.loading),
        };
      }
      return {
        id: tab.id,
        kind: "new-tab",
        title: t("spaces.publishing.browser.newTab"),
        active,
      };
    });
  });
}
