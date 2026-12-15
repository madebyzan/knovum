import { watch, type Ref } from "vue";

import type { Space } from "../model/space";
import {
  captureSavedSpaceView,
  serializeSpaceViewSession,
  type SavedSpaceViewKey,
  type SavedSpaceViewSession,
  type SpaceViewRefs,
  type SpaceViewSession,
} from "./space-view-session";
import { saveWorkbenchSession, type SaveWorkbenchSessionInput } from "./workbench-session";
import type { SpaceWorkbenchTab } from "./workbench-tab";

/** The live workbench state persistence follows, owned by the window session. */
export interface WorkbenchSessionSource extends Pick<SpaceViewRefs, SavedSpaceViewKey> {
  ready: Ref<boolean>;
  tabs: Ref<readonly SpaceWorkbenchTab[]>;
  activeTabId: Ref<string | undefined>;
  activeSpaceId: Ref<string | undefined>;
  draftSpace: Ref<Space | undefined>;
  runtime: {
    retained: ReadonlyMap<string, { view: SpaceViewSession }>;
    deferredViews?: ReadonlyMap<string, SavedSpaceViewSession>;
  };
}

/** Saves the workbench session whenever any tracked navigation or Space view state changes once ready. */
export function useWorkbenchSessionPersistence(source: WorkbenchSessionSource) {
  watch(
    () => collectSessionInput(source),
    (snapshot) => {
      if (snapshot) saveWorkbenchSession(snapshot);
    },
  );
}

function collectSessionInput(source: WorkbenchSessionSource): SaveWorkbenchSessionInput | undefined {
  if (!source.ready.value) return undefined;
  const spaceViews = new Map<string, SavedSpaceViewSession>();
  for (const [spaceId, deferred] of source.runtime.deferredViews ?? []) {
    spaceViews.set(spaceId, deferred);
  }
  for (const [spaceId, retained] of source.runtime.retained) {
    const serialized = serializeSpaceViewSession(retained.view);
    if (serialized) spaceViews.set(spaceId, serialized);
  }
  if (source.activeSpaceId.value) {
    const active = captureSavedSpaceView(source);
    if (active) spaceViews.set(source.activeSpaceId.value, active);
  }
  return {
    tabs: source.tabs.value,
    activeTabId: source.activeTabId.value,
    draftSpaceId: source.draftSpace.value?.id,
    spaceViews,
  };
}
