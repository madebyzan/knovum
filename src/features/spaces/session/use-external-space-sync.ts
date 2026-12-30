import { onScopeDispose, watch } from "vue";

import { logDesktopError } from "../../../foundation/desktop/logger";
import { formatErrorDiagnostic } from "../../../foundation/errors/error-format";
import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import { listenEvent } from "../../../foundation/ipc/listen-event";
import type { QuickCaptureNavigatePayload } from "../../../shared/contracts/generated/core/QuickCaptureNavigatePayload";
import { tauriEvents } from "../../../shared/contracts/generated/core/tauri-events";
import { scheduleSpaceKnowledgeIndex } from "../structure/indexing/index-scheduler";
import { invalidateSpaceWikiLinks } from "../structure/wikilinks-query";
import { getCanvasEditorSession } from "./canvas/editor-session";
import { refreshSpace } from "./space-cache-reconciliation";
import type { SpaceSessionContext } from "./space-session-context";
import { openSpace } from "./workbench-navigation-actions";

const MAX_TRAY_RECENT_SPACES = 3;

/**
 * Keeps open or retained Space sessions, semantic indexes, tray recent Spaces, and Quick Capture
 * navigation requests synchronized with background capture and system tray actions.
 */
export function useExternalSpaceSync(context: SpaceSessionContext) {
  let disposed = false;

  const externalSync = listenEvent(tauriEvents.spacesExternalChanged, (spaceId) => {
    scheduleSpaceKnowledgeIndex(spaceId);
    invalidateSpaceWikiLinks(spaceId);
    if (context.activeSpaceId.value === spaceId) {
      void refreshSpace(context).catch((error: unknown) => {
        void logDesktopError(`External Space sync refresh failed: ${formatErrorDiagnostic(error)}`);
      });
      return;
    }
    context.runtime.retained.delete(spaceId);
  });

  const navigateSync = listenEvent(tauriEvents.quickCaptureNavigate, (payload) => {
    void handleQuickCaptureNavigate(context, payload).catch((error: unknown) => {
      void logDesktopError(`Quick Capture navigation failed: ${formatErrorDiagnostic(error)}`);
    });
  });

  let lastTraySignature = "";
  watch(
    () =>
      context.spaces.value
        .filter((space) => !space.archivedAt && space.kind !== "inbox")
        .toSorted((left, right) => right.lastOpenedAt - left.lastOpenedAt)
        .slice(0, MAX_TRAY_RECENT_SPACES)
        .map((space) => ({ spaceId: space.id, title: space.title })),
    (recentSpaces) => {
      const signature = recentSpaces.map((space) => `${space.spaceId}:${space.title}`).join("\u0000");
      if (signature === lastTraySignature) return;
      lastTraySignature = signature;
      void invokeCommand("plugin:desktop|set_tray_recent_spaces", { spaces: recentSpaces }).catch(
        () => undefined,
      );
    },
    { immediate: true },
  );

  void externalSync.then((unlisten) => (disposed ? unlisten() : undefined)).catch(() => undefined);
  void navigateSync.then((unlisten) => (disposed ? unlisten() : undefined)).catch(() => undefined);
  onScopeDispose(() => {
    disposed = true;
    void externalSync.then((unlisten) => unlisten()).catch(() => undefined);
    void navigateSync.then((unlisten) => unlisten()).catch(() => undefined);
  });
}

async function handleQuickCaptureNavigate(
  context: SpaceSessionContext,
  payload: QuickCaptureNavigatePayload,
): Promise<void> {
  const targetSpaceId = payload.openInbox
    ? context.spaces.value.find((space) => space.kind === "inbox")?.id
    : (payload.spaceId ?? undefined);
  if (!targetSpaceId) return;

  if (context.activeSpaceId.value !== targetSpaceId) {
    await openSpace(context, targetSpaceId);
  } else {
    await refreshSpace(context);
  }
  if (payload.nodeId) {
    getCanvasEditorSession().reveal([payload.nodeId], "focus");
  }
}
