import { getCurrentScope, onScopeDispose, watch, type Ref } from "vue";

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

const SESSION_PERSIST_DEBOUNCE_MS = 250;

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

/**
 * Debounces workbench session writes off Frame 0 so synchronous `localStorage.setItem` never stalls
 * tab switches or reader drags on WKWebView, while flushing synchronously on beforeunload,
 * pagehide, and scope disposal.
 */
export function useWorkbenchSessionPersistence(source: WorkbenchSessionSource) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pendingSnapshot: SaveWorkbenchSessionInput | undefined;

  function flush() {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
    const snapshot = pendingSnapshot;
    pendingSnapshot = undefined;
    if (snapshot) saveWorkbenchSession(snapshot);
  }

  watch(
    () => collectSessionInput(source),
    (snapshot) => {
      if (!snapshot) return;
      pendingSnapshot = snapshot;
      if (timer !== undefined) clearTimeout(timer);
      timer = setTimeout(flush, SESSION_PERSIST_DEBOUNCE_MS);
    },
  );

  if (getCurrentScope()) {
    const onUnload = () => flush();
    if (typeof window !== "undefined") {
      window.addEventListener("pagehide", onUnload);
      window.addEventListener("beforeunload", onUnload);
    }
    onScopeDispose(() => {
      if (typeof window !== "undefined") {
        window.removeEventListener("pagehide", onUnload);
        window.removeEventListener("beforeunload", onUnload);
      }
      flush();
    });
  }

  return { flush };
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
