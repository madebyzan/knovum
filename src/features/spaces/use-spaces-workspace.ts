import { computed, defineAsyncComponent } from "vue";

import { i18n } from "../../foundation/i18n/instance";
import { workbenchWidthLimits } from "../../shared/contracts/generated/core/contract-values";
import type { WorkspaceDefinition } from "../../shared/contracts/workspace-definition";
import { useSpaceCommands } from "./commands/use-space-commands";
import { useSpaceStore } from "./session/space-store";
import { registerCanvasContributions } from "./workspace/register-canvas-contributions";

export function useSpacesWorkspace(): WorkspaceDefinition {
  registerCanvasContributions();
  const store = useSpaceStore();
  return {
    view: defineAsyncComponent(() => import("./SpaceView.vue")),
    sidebar: defineAsyncComponent(() => import("./workspace/presentation/SpaceSidebar.vue")),
    rightSidebar: defineAsyncComponent(() => import("./workspace/presentation/SpaceRightSidebar.vue")),
    toolbarLeading: defineAsyncComponent(() => import("./workspace/presentation/SpaceHistoryControls.vue")),
    rightSidebarLayout: {
      defaultWidthPx: 520,
      minWidthPx: 360,
      maxWidthPx: workbenchWidthLimits.rightSidebar[1],
    },
    openDefaultRightSidebar: () => {},
    rightSidebarAvailable: computed(() => store.workbench.rightSidebar),
    currentScope: computed(() =>
      store.workbench.tabSurface && store.activeSpace
        ? {
            kind: "space",
            id: store.activeSpace.id,
            label:
              store.activeSpace.kind === "inbox"
                ? i18n.global.t("spaces.space.inbox")
                : store.activeSpace.title,
          }
        : undefined,
    ),
    toolbar: defineAsyncComponent(() => import("./workspace/presentation/SpaceWorkbenchTabs.vue")),
    useCommands: useSpaceCommands,
  };
}
