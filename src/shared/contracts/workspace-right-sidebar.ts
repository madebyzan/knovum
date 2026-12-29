import type { ComputedRef, InjectionKey } from "vue";

export interface WorkspaceRightSidebarController {
  open: () => void;
  close: () => void;
  openState?: ComputedRef<boolean>;
  expanded?: ComputedRef<boolean>;
  /** True only while the right sidebar panel itself is sliding open or closed. */
  panelSliding?: ComputedRef<boolean>;
  /** True while the right sidebar's visible rect is actively moving or resizing (e.g. sash drag). */
  geometryTransitioning?: ComputedRef<boolean>;
  /** True while the floating (unpinned) left sidebar preview drawer is overlapping the stage. */
  sidebarPreviewOpen?: ComputedRef<boolean>;
  toggleExpand?: () => void;
  exitExpand?: () => void;
}

export const workspaceRightSidebarKey: InjectionKey<WorkspaceRightSidebarController> =
  Symbol("workspace-right-sidebar");
