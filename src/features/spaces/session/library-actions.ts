import { error as logError } from "@tauri-apps/plugin-log";
import { nextTick } from "vue";

import { formatErrorDiagnostic } from "../../../foundation/errors/error-format";
import type { SpaceLibraryScope } from "../model/space";
import { flushSpaceSessionPersistence, hasBlockingSessionParticipants } from "./session-participants";
import type { SpaceState } from "./session-state";
import type { SpaceSessionContext } from "./space-session-context";
import { transitionActiveSpaceSession } from "./space-transition";

export async function showSpaceLibrary(
  state: SpaceState,
  context: SpaceSessionContext,
  scope: SpaceLibraryScope,
) {
  if (state.surface.value.kind === "library") {
    state.libraryScope.value = scope;
    return;
  }
  const space = state.activeSpace.value;
  if (!space) throw new Error("Space requires an active space");
  const outgoingScope = { spaceIds: [space.id] };
  const mustBlockOutgoing =
    context.history.pendingMutations > 0 || hasBlockingSessionParticipants(outgoingScope);
  if (!mustBlockOutgoing) {
    void flushSpaceSessionPersistence(outgoingScope).catch((error: unknown) =>
      logError(`Background Space session flush failed: ${formatErrorDiagnostic(error)}`),
    );
    context.captureOverview();
    state.libraryScope.value = scope;
    state.workspaceDestination.value = "library";
    return;
  }
  await transitionActiveSpaceSession(context, async () => {
    state.libraryScope.value = scope;
    state.workspaceDestination.value = "library";
    await nextTick();
  });
}
