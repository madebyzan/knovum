import { clearSpaceHistory } from "../structure/history/stack";
import type { SpaceSessionContent } from "./space-projection";
import type { SpaceSessionContext } from "./space-session-context";
import {
  applySpaceViewSession,
  captureSpaceViewSession,
  defaultSpaceViewSession,
  type SpaceViewSession,
} from "./space-view-session";

let hydratingContentDepth = 0;

export function isHydratingSpaceContent(): boolean {
  return hydratingContentDepth > 0;
}

export function withSpaceContentHydration<T>(action: () => T): T {
  hydratingContentDepth += 1;
  try {
    return action();
  } finally {
    hydratingContentDepth -= 1;
  }
}

/** The content of a Space that has none yet, such as an unsaved draft. */
export function emptySpaceContent(): SpaceSessionContent {
  return {
    nodes: [],
    scenes: [],
    relations: [],
    editSnapshot: { editRevision: 0, structure: [], layouts: [], relationStyles: [] },
  };
}

/** Retains a Space that tabs reference but that was never active, so it has no history yet. */
export function retainSpaceSession(
  context: SpaceSessionContext,
  spaceId: string,
  content: SpaceSessionContent,
  view: SpaceViewSession = defaultSpaceViewSession(),
) {
  context.runtime.retained.set(spaceId, { content, view, undoStack: [], redoStack: [] });
}

/** Retains the active Space's session, then makes `content` and the next Space's history current. */
export function switchSpaceSession(
  context: SpaceSessionContext,
  nextSpaceId: string,
  content: SpaceSessionContent,
  initialView?: SpaceViewSession,
) {
  const { retained } = context.runtime;
  const currentSpaceId = context.activeSpaceId.value;
  // Never cache an unloaded or failed placeholder Space into `retained` when switching away.
  if (currentSpaceId && !context.loading.value && context.runtime.failedSpaceId !== currentSpaceId) {
    retained.set(currentSpaceId, {
      content: {
        nodes: context.nodes.value,
        scenes: context.scenes.value,
        relations: context.relations.value,
        editSnapshot: context.editSnapshot.value,
        canvasViewState: context.canvasViewState.value,
        sessionRevision: context.sessionRevision.value,
      },
      view: captureSpaceViewSession(context),
      undoStack: context.history.undoStack,
      redoStack: context.history.redoStack,
    });
  }
  const next = retained.get(nextSpaceId);
  retained.delete(nextSpaceId);
  if (next) {
    context.history.undoStack = next.undoStack;
    context.history.redoStack = next.redoStack;
  } else clearSpaceHistory(context.history);
  applySpaceContent(context, content);
  applySpaceViewSession(context, initialView ?? next?.view ?? defaultSpaceViewSession());
}

/** Hydrates an already-active loading Space once its asynchronous projection resolves. */
export function hydrateActiveSpaceSession(
  context: SpaceSessionContext,
  content: SpaceSessionContent,
  restoredView?: SpaceViewSession,
) {
  applySpaceContent(context, content);
  if (restoredView) applySpaceViewSession(context, restoredView);
}

function applySpaceContent(context: SpaceSessionContext, content: SpaceSessionContent) {
  withSpaceContentHydration(() => {
    context.nodes.value = content.nodes;
    context.scenes.value = content.scenes;
    context.relations.value = content.relations;
    context.editSnapshot.value = content.editSnapshot;
    context.canvasViewState.value = content.canvasViewState;
    context.sessionRevision.value = content.sessionRevision;
    if (context.thumbnailDirty) context.thumbnailDirty.value = false;
  });
}
