import type { InjectionKey, ShallowRef } from "vue";

/**
 * Provides the right column's topbar content host from `AppShell` / `WorkspaceToolbar`
 * so `SpaceContextHeader` (e.g. `SpaceConversationHeader`) renders inline in the third
 * column's topbar instead of stacking a duplicate 40px header below it.
 */
export const workspaceRightTopbarSlotKey: InjectionKey<ShallowRef<HTMLElement | null>> = Symbol(
  "knovum-workspace-right-topbar-slot",
);
