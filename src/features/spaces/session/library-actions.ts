import { nextTick } from "vue";

import { logDesktopError } from "../../../foundation/desktop/logger";
import { formatErrorDiagnostic } from "../../../foundation/errors/error-format";
import type { SpaceLibraryScope } from "../model/space";
import { flushSpaceSessionBackground, hasBlockingSessionParticipants } from "./session-participants";
import type { SpaceState } from "./session-state";
import type { SpaceSessionContext } from "./space-session-context";
import { transitionActiveSpaceSession } from "./space-transition";

async function switchWorkspaceDestination(
  state: SpaceState,
  context: SpaceSessionContext,
  destination: "library" | "publishing",
  beforeEnter?: () => void,
) {
  const space = state.activeSpace.value;
  if (!space) throw new Error("Space requires an active space");
  const outgoingScope = { spaceIds: [space.id] };
  if (!hasBlockingSessionParticipants(outgoingScope)) {
    void flushSpaceSessionBackground(outgoingScope).catch((error: unknown) =>
      logDesktopError(`Background Space session flush failed: ${formatErrorDiagnostic(error)}`),
    );
    context.captureOverview();
    beforeEnter?.();
    state.workspaceDestination.value = destination;
    return;
  }
  await transitionActiveSpaceSession(context, async () => {
    beforeEnter?.();
    state.workspaceDestination.value = destination;
    await nextTick();
  });
}

export async function showSpaceLibrary(
  state: SpaceState,
  context: SpaceSessionContext,
  scope: SpaceLibraryScope,
) {
  if (state.surface.value.kind === "library") {
    state.libraryScope.value = scope;
    return;
  }
  await switchWorkspaceDestination(state, context, "library", () => {
    state.libraryScope.value = scope;
  });
}

export async function showSpacePublishing(state: SpaceState, context: SpaceSessionContext) {
  if (state.surface.value.kind === "publishing") return;
  await switchWorkspaceDestination(state, context, "publishing");
}
