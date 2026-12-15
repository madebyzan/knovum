import { nextTick } from "vue";

import { closeSpaceMutationAdmission, waitForSpaceMutations } from "../structure/history/mutation-barrier";
import { runCanvasSessionTransition } from "./canvas/editor-session";
import { flushSpaceSessionCommits } from "./session-participants";
import type { SpaceSessionContext } from "./space-session-context";

export function transitionActiveSpaceSession<T>(
  context: SpaceSessionContext,
  transition: () => Promise<T>,
  purpose: "switch" | "close" = "switch",
) {
  return runCanvasSessionTransition(async () => {
    let reopenMutations: (() => void) | undefined;
    try {
      await flushSpaceSessionCommits(
        async () => {
          reopenMutations = closeSpaceMutationAdmission(context.history);
          await waitForSpaceMutations(context.history);
        },
        purpose === "close"
          ? {}
          : { spaceIds: context.activeSpaceId.value ? [context.activeSpaceId.value] : [] },
      );
      await nextTick();
      context.captureOverview({ immediate: purpose === "close" });
      return await transition();
    } finally {
      reopenMutations?.();
    }
  });
}

export function commitActiveSpaceSession(context: SpaceSessionContext) {
  return transitionActiveSpaceSession(context, async () => {}, "close");
}
