import { computed } from "vue";

import { useRightSidebarTabStore } from "../../session/right-sidebar-tab-store";
import { useRightSidebarPanels, type RightSidebarTabView } from "./right-sidebar-panel-registry";

export function useRightSidebarTabViews() {
  const tabStore = useRightSidebarTabStore();
  const registry = useRightSidebarPanels();

  return computed<readonly RightSidebarTabView[]>(() =>
    tabStore.tabs.flatMap((tab) => {
      const panel = registry.getPanel(tab.kind);
      return panel ? [panel.resolveTabView(tab as never, tab.id === tabStore.activeTabId)] : [];
    }),
  );
}
