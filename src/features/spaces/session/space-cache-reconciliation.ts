import { isEqual } from "es-toolkit";
import type { Ref } from "vue";

import { spaceMutationAdmissions, waitForSpaceMutations } from "../structure/history/mutation-barrier";
import { releaseKnowledgeIndex } from "../structure/indexing/index-scheduler";
import { withSpaceContentHydration } from "./retained-space-sessions";
import { loadSpaceSessionProjection, type SpaceSessionContent } from "./space-projection";
import type { SpaceSessionContext } from "./space-session-context";
import { referencedSpaceIds } from "./workbench-tab";
import { discardSpaceWorkbenchTabs } from "./workbench-tab-state";

function fetchSessionProjection(
  spaceId: string,
  knownRevision: string | undefined,
): Promise<SpaceSessionContent | undefined> {
  return knownRevision
    ? loadSpaceSessionProjection(spaceId, knownRevision)
    : loadSpaceSessionProjection(spaceId);
}

/**
 * Reloads the projection of the Space that is already open without disturbing in-flight switches.
 */
export async function refreshSpace(context: SpaceSessionContext) {
  const spaceId = context.activeSpaceId.value;
  if (!spaceId || context.runtime.pendingSpaceId) return;
  const openGeneration = context.runtime.openGeneration;
  const refreshGeneration = (context.runtime.refreshGeneration ?? 0) + 1;
  context.runtime.refreshGeneration = refreshGeneration;
  let admitted: number;
  let projection: SpaceSessionContent | undefined;
  do {
    // oxlint-disable-next-line eslint/no-await-in-loop -- Each read waits for the edits the previous one overlapped.
    await waitForSpaceMutations(context.history);
    admitted = spaceMutationAdmissions(context.history);
    // oxlint-disable-next-line eslint/no-await-in-loop -- Reads are sequential by design: only the last may apply.
    projection = await fetchSessionProjection(spaceId, context.sessionRevision.value);
    if (
      openGeneration !== context.runtime.openGeneration ||
      refreshGeneration !== context.runtime.refreshGeneration ||
      context.activeSpaceId.value !== spaceId
    )
      return;
  } while (admitted !== spaceMutationAdmissions(context.history));
  if (projection) applyRefreshedProjection(context, projection);
}

function applyRefreshedProjection(context: SpaceSessionContext, projection: SpaceSessionContent) {
  const wasThumbnailDirty = context.thumbnailDirty?.value ?? false;
  withSpaceContentHydration(() => {
    reconcileById(context.nodes, projection.nodes);
    reconcileById(context.scenes, projection.scenes);
    reconcileById(context.relations, projection.relations);
    if (!isEqual(context.editSnapshot.value, projection.editSnapshot)) {
      context.editSnapshot.value = projection.editSnapshot;
    }
    if (!isEqual(context.canvasViewState.value, projection.canvasViewState)) {
      context.canvasViewState.value = projection.canvasViewState;
    }
    context.sessionRevision.value = projection.sessionRevision;
    if (context.thumbnailDirty && !wasThumbnailDirty) context.thumbnailDirty.value = false;
  });
}

/**
 * Applies a reloaded list while keeping the object of every entry the reload found unchanged, so
 * only what changed re-renders and caches keyed by content identity stay warm.
 */
export function reconcileById<T extends { id: string }>(target: Ref<T[]>, next: readonly T[]) {
  const currentById = new Map(target.value.map((entry) => [entry.id, entry]));
  const reconciled = next.map((entry) => {
    const current = currentById.get(entry.id);
    return current && isEqual(current, entry) ? current : entry;
  });
  const unchanged =
    reconciled.length === target.value.length &&
    reconciled.every((entry, index) => entry === target.value[index]);
  if (!unchanged) target.value = reconciled;
}

/** Releases the retained session of every Space the remaining tabs no longer reference. */
export function releaseUnreferencedSpaces(context: SpaceSessionContext, previous: readonly string[]) {
  const referenced = new Set(referencedSpaceIds(context.tabs.value));
  for (const spaceId of previous) {
    if (referenced.has(spaceId)) continue;
    context.runtime.retained.delete(spaceId);
    context.runtime.deferredViews?.delete(spaceId);
    releaseKnowledgeIndex(spaceId);
    if (context.draftSpace.value?.id !== spaceId) continue;
    context.draftSpace.value = undefined;
    discardSpaceWorkbenchTabs(context, spaceId);
  }
}
