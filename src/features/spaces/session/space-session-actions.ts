import { isEqual } from "es-toolkit";
import type { Ref } from "vue";

import type { Space } from "../model/space";
import { spaceMutationAdmissions, waitForSpaceMutations } from "../structure/history/mutation-barrier";
import { releaseKnowledgeIndex, scheduleSpaceKnowledgeIndex } from "../structure/indexing/index-scheduler";
import {
  emptySpaceContent,
  hydrateActiveSpaceSession,
  retainSpaceSession,
  switchSpaceSession,
} from "./retained-space-sessions";
import { markSessionSpaceOpened } from "./space-creation";
import { loadSpaceSessionProjection, type SpaceSessionContent } from "./space-projection";
import type { SpaceSessionContext } from "./space-session-context";
import { restoreSpaceViewSession, type SpaceViewSession } from "./space-view-session";
import { referencedSpaceIds } from "./workbench-tab";
import { discardSpaceWorkbenchTabs } from "./workbench-tab-state";

export interface SpaceSessionSwitchPlan {
  /** Whether the target Space already has synchronous content (draft or retained). */
  ready: boolean;
  /** Whether the Space came from the retained cache and should be revalidated after paint. */
  retained: boolean;
  /** Waits for uncached content without mutating the active Space (`false` if superseded). */
  preload(): Promise<boolean>;
  /**
   * Switches the active Space immediately on Frame 0. Returns `false` if superseded by a newer
   * switch before activation ran.
   */
  commitSwitch(): boolean;
  /** Resolves once the target Space's content is hydrated (`false` if superseded by a newer click). */
  complete(): Promise<boolean>;
}

function consumeDeferredView(
  context: SpaceSessionContext,
  spaceId: string,
  content: SpaceSessionContent,
): SpaceViewSession | undefined {
  const saved = context.runtime.deferredViews?.get(spaceId);
  if (!saved) return undefined;
  context.runtime.deferredViews?.delete(spaceId);
  return restoreSpaceViewSession(saved, content);
}

/**
 * Prepares a Frame-0 switch to `spaceId` without waiting for SQLite IPC before activating the tab.
 *
 * - Draft and retained Spaces switch 100% synchronously on Frame 0.
 * - Uncached Spaces start fetching their projection immediately, enter the target tab in its
 *   loading state on Frame 0, and hydrate in place once the projection resolves. If the user
 *   clicks away to another tab mid-load, the resolved projection is retained for 0ms return later.
 */
export function prepareSpaceSessionSwitch(
  context: SpaceSessionContext,
  spaceId: string,
): SpaceSessionSwitchPlan {
  const generation = ++context.runtime.openGeneration;
  if (context.draftSpace.value?.id === spaceId) {
    return {
      ready: true,
      retained: false,
      preload: async () => generation === context.runtime.openGeneration,
      commitSwitch() {
        if (generation !== context.runtime.openGeneration) return false;
        switchSpaceSession(context, spaceId, emptySpaceContent());
        context.runtime.pendingSpaceId = undefined;
        context.runtime.failedSpaceId = undefined;
        context.loading.value = false;
        return true;
      },
      complete: async () => generation === context.runtime.openGeneration,
    };
  }
  const retained = context.runtime.retained.get(spaceId)?.content;
  if (retained) {
    return {
      ready: true,
      retained: true,
      preload: async () => generation === context.runtime.openGeneration,
      commitSwitch() {
        if (generation !== context.runtime.openGeneration) return false;
        activateSpaceSession(context, spaceId, retained);
        context.runtime.pendingSpaceId = undefined;
        context.runtime.failedSpaceId = undefined;
        context.loading.value = false;
        void markSessionSpaceOpened(context, spaceId).catch(() => {});
        return true;
      },
      complete: async () => generation === context.runtime.openGeneration,
    };
  }
  const pendingProjection = loadSpaceSessionProjection(spaceId);
  let resolvedContent: SpaceSessionContent | undefined;
  let hydrated = false;
  void pendingProjection.then(
    (content) => {
      resolvedContent = content;
      return content;
    },
    () => undefined,
  );
  return {
    ready: false,
    retained: false,
    preload: async () => {
      await pendingProjection;
      return generation === context.runtime.openGeneration;
    },
    commitSwitch() {
      if (generation !== context.runtime.openGeneration) return false;
      if (resolvedContent) {
        activateSpaceSession(
          context,
          spaceId,
          resolvedContent,
          consumeDeferredView(context, spaceId, resolvedContent),
        );
        context.runtime.pendingSpaceId = undefined;
        context.runtime.failedSpaceId = undefined;
        context.loading.value = false;
        void markSessionSpaceOpened(context, spaceId).catch(() => {});
        hydrated = true;
        return true;
      }
      context.runtime.pendingSpaceId = spaceId;
      switchSpaceSession(context, spaceId, emptySpaceContent());
      context.runtime.failedSpaceId = undefined;
      context.loading.value = true;
      return true;
    },
    complete: async () => {
      if (hydrated) return generation === context.runtime.openGeneration;
      try {
        const content = await pendingProjection;
        if (generation !== context.runtime.openGeneration) {
          if (
            referencedSpaceIds(context.tabs.value).includes(spaceId) &&
            context.activeSpaceId.value !== spaceId &&
            !context.runtime.retained.has(spaceId)
          ) {
            retainSpaceSession(context, spaceId, content, consumeDeferredView(context, spaceId, content));
          }
          return false;
        }
        context.runtime.failedSpaceId = undefined;
        hydrateActiveSpaceSession(context, content, consumeDeferredView(context, spaceId, content));
        scheduleSpaceKnowledgeIndex(spaceId);
        void markSessionSpaceOpened(context, spaceId).catch(() => {});
        return true;
      } catch (error) {
        if (generation === context.runtime.openGeneration) context.runtime.failedSpaceId = spaceId;
        throw error;
      } finally {
        if (generation === context.runtime.openGeneration) {
          context.runtime.pendingSpaceId = undefined;
          context.loading.value = false;
        }
      }
    },
  };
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
