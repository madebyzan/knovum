import { getActivePinia, storeToRefs } from "pinia";
import { computed } from "vue";

import { createSpaceMediaState } from "../media/media-state";
import { useSpacePlaybackStore } from "../media/playback-store";
import { createSpaceHistoryState } from "../structure/history/history-state";
import { createWorkbenchNavigationState } from "../workspace/navigation-history";
import { spaceWorkbenchCapabilities } from "../workspace/space-surface";
import { createSpaceWorkbenchTabs } from "../workspace/workbench-tab-state";
import { createSpaceContentState } from "./content-state";
import { createSpaceUiState } from "./workbench-state";

export function createSpaceState() {
  const ui = createSpaceUiState();
  const content = createSpaceContentState();
  const workbench = createSpaceWorkbenchTabs(content);
  const playback = getActivePinia() ? storeToRefs(useSpacePlaybackStore()) : createSpaceMediaState();
  return {
    ...content,
    ...workbench,
    ...ui,
    workbench: computed(() =>
      spaceWorkbenchCapabilities(workbench.surface.value, Boolean(workbench.activeSpaceId.value)),
    ),
    ...playback,
    ...createSpaceHistoryState(),
    ...createWorkbenchNavigationState(),
  };
}

export type SpaceState = ReturnType<typeof createSpaceState>;

const INTERNAL_ONLY_STATE_KEYS = [
  "thumbnailDirty",
  "workspaceDestination",
  "activeTab",
  "history",
  "navigationHistory",
  "navigationIndex",
] as const satisfies readonly (keyof SpaceState)[];

export function spaceSessionBindings(
  state: SpaceState,
): Omit<SpaceState, (typeof INTERNAL_ONLY_STATE_KEYS)[number]> {
  const bindings = { ...state };
  for (const key of INTERNAL_ONLY_STATE_KEYS) delete bindings[key];
  return bindings;
}
