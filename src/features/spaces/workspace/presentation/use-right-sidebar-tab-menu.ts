import { useI18n } from "vue-i18n";

import type { ContextMenuItem } from "../../../../foundation/desktop/context-menu/popup";
import { useRightSidebarTabStore } from "../../session/right-sidebar-tab-store";
import { popupSpaceContextMenu, spaceMenuItem } from "../../session/space-menu";
import { useRightSidebarPanels, type RightSidebarTabView } from "./right-sidebar-panel-registry";

interface RightSidebarTabMenuActions {
  readonly closeTab: (tabId: string) => void;
  readonly closeOtherTabs: (tabId: string) => void;
  readonly closeTabsToRight: (tabId: string) => void;
}

/** Uniform context menu for every right sidebar tab kind, delegating panel-specific items to the registry. */
export function useRightSidebarTabMenu(actions: RightSidebarTabMenuActions) {
  const tabStore = useRightSidebarTabStore();
  const registry = useRightSidebarPanels();
  const { t } = useI18n();

  return (view: RightSidebarTabView) => {
    const index = tabStore.tabs.findIndex(({ id }) => id === view.id);
    const tab = index >= 0 ? tabStore.tabs[index] : undefined;
    const groups: ContextMenuItem[][] = [];
    const panelItems = tab ? registry.getPanel(tab.kind)?.resolveContextMenu?.(tab as never) : undefined;
    if (panelItems && panelItems.length > 0) groups.push(panelItems);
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
