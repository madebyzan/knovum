import type { ComputedRef, InjectionKey } from "vue";

export interface WorkspaceRightSidebarController {
  open: () => void;
  close: () => void;
  openState?: ComputedRef<boolean>;
  expanded?: ComputedRef<boolean>;
  toggleExpand?: () => void;
  exitExpand?: () => void;
}

export const workspaceRightSidebarKey: InjectionKey<WorkspaceRightSidebarController> =
  Symbol("workspace-right-sidebar");
