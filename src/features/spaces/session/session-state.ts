import { omit } from "es-toolkit";
import { getActivePinia, storeToRefs } from "pinia";
import { computed } from "vue";

import type { StrictOmit } from "../../../shared/contracts/strict-omit";
import { createSpaceHistoryState } from "../structure/history/history-state";
import { createSpaceContentState } from "./content-state";
import { createSpaceMediaState } from "./media/media-state";
import { useSpacePlaybackStore } from "./media/playback-store";
import { createWorkbenchNavigationState } from "./navigation-history";
import { spaceWorkbenchCapabilities } from "./space-surface";
import { createSpaceUiState } from "./workbench-state";
import { createSpaceWorkbenchTabs } from "./workbench-tab-state";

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
      spaceWorkbenchCapabilities(workbench.surface.value, workbench.activeSpaceId.value ? "loaded" : "none"),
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
): StrictOmit<SpaceState, (typeof INTERNAL_ONLY_STATE_KEYS)[number]> {
  return omit(state, INTERNAL_ONLY_STATE_KEYS);
}
