import { useI18n } from "vue-i18n";

import type { ContextMenuItem } from "../../../../foundation/desktop/context-menu/popup";
import { useRightSidebarTabStore } from "../../session/right-sidebar-tab-store";
import { popupSpaceContextMenu, spaceMenuItem } from "../../session/space-menu";
import type { RightSidebarTabView } from "./use-right-sidebar-tab-views";

export interface RightSidebarTabMenuActions {
  readonly closeTab: (tabId: string) => void;
  readonly closeOtherTabs: (tabId: string) => void;
  readonly closeTabsToRight: (tabId: string) => void;
  readonly reloadBrowserTab: (browserTabId: string) => void;
  readonly copyBrowserTabUrl: (browserTabId: string) => void;
  readonly openBrowserTabExternal: (browserTabId: string) => void;
}

/** Uniform context menu for every right sidebar tab kind, with browser-specific actions when applicable. */
export function useRightSidebarTabMenu(actions: RightSidebarTabMenuActions) {
  const tabStore = useRightSidebarTabStore();
  const { t } = useI18n();

  return (view: RightSidebarTabView) => {
    const index = tabStore.tabs.findIndex(({ id }) => id === view.id);
    const groups: ContextMenuItem[][] = [];
    if (view.kind === "browser" && view.browserTabId) {
      const browserTabId = view.browserTabId;
      groups.push([
        spaceMenuItem(t("spaces.publishing.browser.reload"), () => actions.reloadBrowserTab(browserTabId)),
        spaceMenuItem(t("spaces.publishing.browser.copyUrl"), () => actions.copyBrowserTabUrl(browserTabId)),
        spaceMenuItem(t("spaces.publishing.browser.openExternal"), () =>
          actions.openBrowserTabExternal(browserTabId),
        ),
      ]);
    }
    groups.push([
      spaceMenuItem(t("spaces.space.tabs.close"), () => actions.closeTab(view.id)),
      spaceMenuItem(t("spaces.space.tabs.closeOthers"), () => actions.closeOtherTabs(view.id), {
        enabled: tabStore.tabs.length > 1,
      }),
      spaceMenuItem(t("spaces.space.tabs.closeToRight"), () => actions.closeTabsToRight(view.id), {
        enabled: index >= 0 && index < tabStore.tabs.length - 1,
      }),
    ]);
    return popupSpaceContextMenu(groups);
  };
}
