import { nextTick } from "vue";

import { logDesktopError } from "../../../foundation/desktop/logger";
import { formatErrorDiagnostic } from "../../../foundation/errors/error-format";
import type { SpaceLibraryScope } from "../model/space";
import { flushSpaceSessionBackground, hasBlockingSessionParticipants } from "./session-participants";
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
  if (!hasBlockingSessionParticipants(outgoingScope)) {
    void flushSpaceSessionBackground(outgoingScope).catch((error: unknown) =>
      logDesktopError(`Background Space session flush failed: ${formatErrorDiagnostic(error)}`),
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
