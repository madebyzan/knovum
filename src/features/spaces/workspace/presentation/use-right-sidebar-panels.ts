import { Compass, MessageCircle, Plus } from "@lucide/vue";
import { markRaw, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { toast } from "../../../../shared/ui/toast";
import { useSpaceBrowser } from "../../browser/use-space-browser";
import { useConversationSessionStore } from "../../conversations/conversation-session-store";
import SpaceConversation from "../../conversations/presentation/SpaceConversation.vue";
import { resolvePlatformIdFromUrl } from "../../publishing/destinations/catalog";
import type { RightSidebarTab } from "../../session/right-sidebar-tab";
import { spaceMenuItem } from "../../session/space-menu";
import {
  createRightSidebarPanelRegistry,
  type RightSidebarPanelDefinition,
  type RightSidebarPanelRegistry,
  type RightSidebarTabRenameController,
} from "./right-sidebar-panel-registry";
import SpaceRightSidebarBrowserStage from "./SpaceRightSidebarBrowserStage.vue";
import SpaceRightSidebarChatActions from "./SpaceRightSidebarChatActions.vue";
import SpaceRightSidebarLauncher from "./SpaceRightSidebarLauncher.vue";

function createChatRenameController(
  session: ReturnType<typeof useConversationSessionStore>,
): RightSidebarTabRenameController {
  const editing = shallowRef(false);
  const draft = shallowRef("");
  let saving = false;

  watch(
    () => session.selectedConversation,
    (conversation) => {
      draft.value = conversation?.title ?? "";
      editing.value = false;
    },
  );

  return {
    editing,
    draft,
    begin() {
      if (!session.selectedConversation) return;
      draft.value = session.selectedConversation.title;
      editing.value = true;
    },
    async commit() {
      if (!editing.value || saving) return;
      saving = true;
      try {
        await session.renameSelected(draft.value);
        editing.value = false;
      } catch (cause) {
        toast.error(getErrorMessage(cause));
      } finally {
        saving = false;
      }
    },
    cancel() {
      editing.value = false;
    },
  };
}

async function runBrowserAction(action: () => Promise<void>) {
  try {
    await action();
  } catch (cause) {
    toast.error(getErrorMessage(cause));
  }
}

/**
 * Registers all built-in right-sidebar auxiliary panels behind one uniform contract.
 * Adding a new independent right-sidebar tab only requires registering a definition here.
 */
export function useRightSidebarPanelsRegistration(): RightSidebarPanelRegistry {
  const { t } = useI18n();
  const session = useConversationSessionStore();
  const browser = useSpaceBrowser();

  const chatPanel: RightSidebarPanelDefinition<Extract<RightSidebarTab, { kind: "chat" }>> = {
    kind: "chat",
    scope: "space",
    mountPolicy: "keep-alive",
    animateEnter: true,
    component: markRaw(SpaceConversation),
    headerActions: markRaw(SpaceRightSidebarChatActions),
    rename: createChatRenameController(session),
    resolveTabView: (tab, active) => {
      const conversation = tab.conversationId
        ? session.conversations.find(({ id }) => id === tab.conversationId)
        : undefined;
      return {
        id: tab.id,
        kind: "chat",
        title: conversation?.title || t("spaces.conversation.title"),
        active,
        icon: MessageCircle,
        renamable: Boolean(tab.conversationId),
      };
    },
    onActivate: (tab) => {
      if (tab.conversationId !== (session.selectedConversationId ?? "")) {
        void session.selectConversation(tab.conversationId);
      }
    },
  };

  const browserPanel: RightSidebarPanelDefinition<Extract<RightSidebarTab, { kind: "browser" }>> = {
    kind: "browser",
    scope: "space",
    mountPolicy: "lazy",
    component: markRaw(SpaceRightSidebarBrowserStage),
    resolveTabView: (tab, active) => {
      const browserTab = browser.tabs.value.find(({ id }) => id === tab.browserTabId);
      return {
        id: tab.id,
        kind: "browser",
        title: browserTab?.title || t("spaces.browser.newTab"),
        active,
        icon: Compass,
        faviconUrl: browserTab?.faviconUrl,
        platformId: browserTab ? resolvePlatformIdFromUrl(browserTab.url) : undefined,
        loading: Boolean(browserTab?.loading),
      };
    },
    resolveContextMenu: (tab) => [
      spaceMenuItem(
        t("spaces.browser.reload"),
        () => void runBrowserAction(() => browser.reloadTab(tab.browserTabId)),
      ),
      spaceMenuItem(
        t("spaces.browser.copyUrl"),
        () =>
          void runBrowserAction(async () => {
            if (await browser.copyTabUrl(tab.browserTabId)) toast.success(t("spaces.browser.urlCopied"));
          }),
      ),
      spaceMenuItem(
        t("spaces.browser.openExternal"),
        () => void runBrowserAction(() => browser.openTabInExternalBrowser(tab.browserTabId)),
      ),
    ],
    onActivate: (tab) => {
      browser.activeTabId.value = tab.browserTabId;
    },
    onDeactivate: () => {
      browser.activeTabId.value = null;
    },
    onClose: (tab) => browser.closeTab(tab.browserTabId),
  };

  const newTabPanel: RightSidebarPanelDefinition<Extract<RightSidebarTab, { kind: "new-tab" }>> = {
    kind: "new-tab",
    scope: "space",
    mountPolicy: "lazy",
    component: markRaw(SpaceRightSidebarLauncher),
    resolveTabView: (tab, active) => ({
      id: tab.id,
      kind: "new-tab",
      title: t("spaces.browser.newTab"),
      active,
      icon: Plus,
    }),
  };

  return createRightSidebarPanelRegistry([
    chatPanel as RightSidebarPanelDefinition,
    browserPanel as RightSidebarPanelDefinition,
    newTabPanel as RightSidebarPanelDefinition,
  ]);
}
