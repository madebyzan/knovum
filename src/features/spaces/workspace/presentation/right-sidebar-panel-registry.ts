import { inject, provide, type Component, type InjectionKey, type Ref } from "vue";

import type { ContextMenuItem } from "../../../../foundation/desktop/context-menu/popup";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import type { RightSidebarTab } from "../../session/right-sidebar-tab";

export type RightSidebarPanelScope = "space" | "global";
export type RightSidebarPanelMountPolicy = "keep-alive" | "lazy";

export interface RightSidebarTabView {
  readonly id: string;
  readonly kind: RightSidebarTab["kind"];
  readonly title: string;
  readonly active: boolean;
  readonly icon: Component;
  readonly renamable?: boolean | undefined;
  readonly faviconUrl?: string | undefined;
  readonly platformId?: SocialPlatformId | undefined;
  readonly loading?: boolean | undefined;
}

export interface RightSidebarTabRenameController {
  readonly editing: Ref<boolean>;
  readonly draft: Ref<string>;
  begin: () => Promise<void> | void;
  commit: () => Promise<void> | void;
  cancel: () => void;
}

export interface RightSidebarPanelDefinition<T extends RightSidebarTab = RightSidebarTab> {
  readonly kind: T["kind"];
  readonly scope: RightSidebarPanelScope;
  readonly mountPolicy: RightSidebarPanelMountPolicy;
  readonly component: Component;
  readonly headerActions?: Component | undefined;
  readonly rename?: RightSidebarTabRenameController | undefined;
  readonly animateEnter?: boolean | undefined;
  resolveTabView: (tab: T, active: boolean) => RightSidebarTabView;
  resolveContextMenu?: (tab: T) => ContextMenuItem[];
  onActivate?: (tab: T) => void;
  onDeactivate?: () => void;
  onClose?: (tab: T) => Promise<void> | void;
}

export interface RightSidebarPanelRegistry {
  readonly panels: readonly RightSidebarPanelDefinition[];
  getPanel: <K extends RightSidebarTab["kind"]>(
    kind: K,
  ) => RightSidebarPanelDefinition<Extract<RightSidebarTab, { kind: K }>> | undefined;
}

const rightSidebarPanelRegistryKey: InjectionKey<RightSidebarPanelRegistry> = Symbol(
  "knovum.rightSidebarPanelRegistry",
);

export function createRightSidebarPanelRegistry(
  panels: readonly RightSidebarPanelDefinition[],
): RightSidebarPanelRegistry {
  const byKind = new Map<RightSidebarTab["kind"], RightSidebarPanelDefinition>(
    panels.map((panel) => [panel.kind, panel]),
  );
  return {
    panels,
    getPanel: (kind) =>
      byKind.get(kind) as
        | RightSidebarPanelDefinition<Extract<RightSidebarTab, { kind: typeof kind }>>
        | undefined,
  };
}

export function provideRightSidebarPanels(registry: RightSidebarPanelRegistry): void {
  provide(rightSidebarPanelRegistryKey, registry);
}

export function useRightSidebarPanels(): RightSidebarPanelRegistry {
  const registry = inject(rightSidebarPanelRegistryKey);
  if (!registry) throw new Error("Right sidebar panel registry must be provided by SpaceRightSidebar");
  return registry;
}
