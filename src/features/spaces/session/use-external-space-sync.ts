import { onScopeDispose } from "vue";

import { listenEvent } from "../../../foundation/ipc/listen-event";
import { tauriEvents } from "../../../shared/contracts/generated/core/tauri-events";
import { scheduleSpaceKnowledgeIndex } from "../structure/indexing/index-scheduler";
import { invalidateSpaceWikiLinks } from "../structure/wikilinks-query";
import { refreshSpace } from "./space-session-actions";
import type { SpaceSessionContext } from "./space-session-context";

/**
 * Keeps open or retained Space sessions and semantic indexes synchronized when Local Bridge or
 * External MCP writes into a Space in the background.
 */
export function useExternalSpaceSync(context: SpaceSessionContext) {
  let disposed = false;
  const registration = listenEvent(tauriEvents.spacesExternalChanged, (spaceId) => {
    scheduleSpaceKnowledgeIndex(spaceId);
    invalidateSpaceWikiLinks(spaceId);
    if (context.activeSpaceId.value === spaceId) {
      void refreshSpace(context);
      return;
    }
    context.runtime.retained.delete(spaceId);
  });
  void registration.then((unlisten) => (disposed ? unlisten() : undefined)).catch(() => undefined);
  onScopeDispose(() => {
    disposed = true;
    void registration.then((unlisten) => unlisten()).catch(() => undefined);
  });
}
