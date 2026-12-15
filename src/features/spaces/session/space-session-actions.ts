import { isEqual } from "es-toolkit";
import type { Ref } from "vue";

import type { Space } from "../model/space";
import { spaceMutationAdmissions, waitForSpaceMutations } from "../structure/history/mutation-barrier";
import { releaseKnowledgeIndex, scheduleSpaceKnowledgeIndex } from "../structure/indexing/index-scheduler";
import { emptySpaceContent, switchSpaceSession } from "./retained-space-sessions";
import { markSessionSpaceOpened } from "./space-creation";
import { loadSpaceSessionProjection, type SpaceSessionContent } from "./space-projection";
import type { SpaceSessionContext } from "./space-session-context";
import type { SpaceViewSession } from "./space-view-session";
import { referencedSpaceIds } from "./workbench-tab";
import { discardSpaceWorkbenchTabs } from "./workbench-tab-state";

interface SpaceSessionSwitch {
  /** Applies the next Space session synchronously, so no render observes a mixed projection. */
  apply(): void;
  /** Whether the session shows content it retained, which work may have changed since. */
  retained: boolean;
}

export interface SpaceSessionLoad {
  complete(): Promise<SpaceSessionSwitch | undefined>;
}

/**
 * Claims the Space switch immediately, so repeated activations coalesce and the workbench can
 * show its loading state, then prepares the next session without activating it. A Space that is
 * open in another tab already holds its session, so only its opening is recorded; any other Space
 * loads its projection first. The caller applies the result together with its tab activation
 * inside a single transition.
 */
export function startSpaceSessionLoad(context: SpaceSessionContext, spaceId: string): SpaceSessionLoad {
  const generation = ++context.runtime.openGeneration;
  if (context.draftSpace.value?.id === spaceId) {
    context.runtime.pendingSpaceId = undefined;
    context.loading.value = false;
    const draft: SpaceSessionSwitch = {
      // A draft has no persisted projection, so its session starts from empty content.
      apply: () => {
        cancelPendingSpaceOpen(context);
        switchSpaceSession(context, spaceId, emptySpaceContent());
      },
      retained: false,
    };
    return { complete: async () => (generation === context.runtime.openGeneration ? draft : undefined) };
  }
  context.runtime.pendingSpaceId = spaceId;
  const retained = context.runtime.retained.get(spaceId)?.content;
  if (!retained) context.loading.value = true;
  // Begin fetching the target Space projection immediately so it overlaps with active-session flush.
  const pendingProjection = retained ? undefined : loadSpaceSessionProjection(spaceId);
  pendingProjection?.then(undefined, () => undefined);
  return {
    complete: () => loadSpaceSession(context, spaceId, generation, { retained, pendingProjection }),
  };
}

async function loadSpaceSession(
  context: SpaceSessionContext,
  spaceId: string,
  generation: number,
  source: {
    retained: SpaceSessionContent | undefined;
    pendingProjection: Promise<SpaceSessionContent> | undefined;
  },
): Promise<SpaceSessionSwitch | undefined> {
  try {
    const content =
      source.retained ?? (await (source.pendingProjection ?? loadSpaceSessionProjection(spaceId)));
    if (generation !== context.runtime.openGeneration) return undefined;
    return {
      apply: () => {
        activateSpaceSession(context, spaceId, content);
        void markSessionSpaceOpened(context, spaceId).catch(() => {});
      },
      retained: Boolean(source.retained),
    };
  } finally {
    if (generation === context.runtime.openGeneration) {
      context.runtime.pendingSpaceId = undefined;
      context.loading.value = false;
    }
  }
}

/** Makes `content` the active session of a persisted Space and keeps its knowledge index current. */
export function activateSpaceSession(
  context: SpaceSessionContext,
  spaceId: string,
  content: SpaceSessionContent,
  initialView?: SpaceViewSession,
) {
  switchSpaceSession(context, spaceId, content, initialView);
  scheduleSpaceKnowledgeIndex(spaceId);
}

export function cancelPendingSpaceOpen(context: SpaceSessionContext) {
  context.runtime.openGeneration += 1;
  context.runtime.pendingSpaceId = undefined;
  if (context.runtime.deferredRefreshTimer !== undefined) {
    clearTimeout(context.runtime.deferredRefreshTimer);
    context.runtime.deferredRefreshTimer = undefined;
  }
  context.pendingTabId.value = undefined;
  context.loading.value = false;
}

export function requireAvailableSpace(context: SpaceSessionContext, spaceId: string): Space {
  const draft = context.draftSpace.value;
  if (draft?.id === spaceId) return draft;
  const space = context.spaces.value.find(
    (candidate) => candidate.id === spaceId && candidate.archivedAt === null,
  );
  if (!space) throw new Error(`Cannot open unavailable space: ${spaceId}`);
  return space;
}

/**
 * Reloads the projection of the Space that is already open.
 *
 * A reload is not a navigation: the canvas session stays mounted, edits stay admitted, and the
 * view changes only where the content changed. Work that publishes into an open Space can
 * therefore report itself as often as it likes without the session flickering underneath the
 * person using it. A read that a local edit overlapped may predate that edit, so it is read again
 * once the session is idle; only a read no edit overlapped replaces what the session shows.
 */
function fetchSessionProjection(
  spaceId: string,
  knownRevision: string | undefined,
): Promise<SpaceSessionContent | undefined> {
  return knownRevision
    ? loadSpaceSessionProjection(spaceId, knownRevision)
    : loadSpaceSessionProjection(spaceId);
}

export async function refreshSpace(context: SpaceSessionContext) {
  const spaceId = context.activeSpaceId.value;
  if (!spaceId || context.runtime.pendingSpaceId) return;
  const generation = ++context.runtime.openGeneration;
  let admitted: number;
  let projection: SpaceSessionContent | undefined;
  do {
    // oxlint-disable-next-line eslint/no-await-in-loop -- Each read waits for the edits the previous one overlapped.
    await waitForSpaceMutations(context.history);
    admitted = spaceMutationAdmissions(context.history);
    // oxlint-disable-next-line eslint/no-await-in-loop -- Reads are sequential by design: only the last may apply.
    projection = await fetchSessionProjection(spaceId, context.sessionRevision.value);
    if (generation !== context.runtime.openGeneration || context.activeSpaceId.value !== spaceId) return;
  } while (admitted !== spaceMutationAdmissions(context.history));
  if (projection) applyRefreshedProjection(context, projection);
}

function applyRefreshedProjection(context: SpaceSessionContext, projection: SpaceSessionContent) {
  const wasThumbnailDirty = context.thumbnailDirty?.value ?? false;
  reconcileById(context.nodes, projection.nodes);
  reconcileById(context.scenes, projection.scenes);
  reconcileById(context.relations, projection.relations);
  if (!isEqual(context.editSnapshot.value, projection.editSnapshot)) {
    context.editSnapshot.value = projection.editSnapshot;
  }
  context.canvasViewState.value = projection.canvasViewState;
  context.sessionRevision.value = projection.sessionRevision;
  if (context.thumbnailDirty && !wasThumbnailDirty) context.thumbnailDirty.value = false;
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
    releaseKnowledgeIndex(spaceId);
    if (context.draftSpace.value?.id !== spaceId) continue;
    context.draftSpace.value = undefined;
    discardSpaceWorkbenchTabs(context, spaceId);
  }
}
