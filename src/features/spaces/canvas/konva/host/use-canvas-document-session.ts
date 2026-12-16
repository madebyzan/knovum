import { useDebounceFn } from "@vueuse/core";
import { shallowRef } from "vue";

import type { SpaceEditSnapshot } from "../../../model/structure/schema/edit-snapshot";
import { registerSpaceSessionParticipant } from "../../../session/session-participants";
import type { CanvasViewport } from "../../core/contracts/canvas-editor-port";
import { projectStructureCanvasDocument } from "../../core/document/structure-canvas-document";
import type { CanvasDocumentV1 } from "../../core/schema/document";
import { canvasViewStateOperations } from "../persistence/canvas-view-state";

interface CanvasDocumentSessionOptions {
  snapshot(): SpaceEditSnapshot;
  reportError(error: unknown): void;
  spaceId(): string;
  persistence(): "draft" | "persisted";
  ensurePersisted(): Promise<void>;
  /** Settles any in-flight live camera gesture into `viewportChanged` before persisting. */
  flushLiveViewport?: () => void;
  initialViewState?: () => CanvasViewport | null | undefined;
  /** True while the active Space projection (which bundles canvasViewState) is still loading. */
  loading?: () => boolean;
}

/**
 * Keeps only an ephemeral Konva adapter document for the single mounted canvas stage.
 * Structure/Layout and camera persist separately; switching Spaces swaps `document` and
 * `documentSpaceId` atomically in-place without tearing down or reallocating the Konva stage.
 *
 * `canvasViewStateOperations` is the sole authoritative source of truth for each Space's camera
 * in this window. Stale `initialViewState` props from retained caches or background refreshes
 * can seed an unseen Space, never overwrite an already-known or committed Space camera.
 */
export function useCanvasDocumentSession(options: CanvasDocumentSessionOptions) {
  const document = shallowRef<CanvasDocumentV1>();
  const documentSpaceId = shallowRef<string>(options.spaceId());
  let activeSpaceId = options.spaceId();
  let activePersisted = options.persistence() === "persisted";
  let viewReadyForSpaceId: string | undefined;
  let committedSnapshot: SpaceEditSnapshot | undefined;
  let pendingView:
    | { spaceId: string; viewport: CanvasDocumentV1["viewport"]; persisted: boolean }
    | undefined;
  let generation = 0;
  const scheduleViewSave = useDebounceFn(() => void flushView().catch(options.reportError), 250);
  const detachSessionCommit = registerSpaceSessionParticipant({
    commit: flushView,
    phase: "persistence",
  });

  function commitDocument(id: string, viewport: CanvasViewport | null | undefined) {
    const snapshot = options.snapshot();
    committedSnapshot = snapshot;
    viewReadyForSpaceId = id;
    documentSpaceId.value = id;
    document.value = projectStructureCanvasDocument(snapshot, viewport ?? undefined);
  }

  function peekKnownView(id: string, persisted: boolean) {
    if (persisted) canvasViewStateOperations.seed(id, options.initialViewState?.());
    const cached = canvasViewStateOperations.peek(id);
    if (cached.known) return cached;
    return persisted ? cached : { known: true as const, view: null };
  }

  async function resolveAndCommitView(id: string, persisted: boolean, currentGeneration: number) {
    const cached = peekKnownView(id, persisted);
    if (cached.known) {
      commitDocument(id, cached.view);
      return;
    }
    const storedView = await canvasViewStateOperations.load(id);
    if (currentGeneration !== generation) return;
    commitDocument(id, storedView);
  }

  async function start() {
    // Flush the outgoing Space's live + pending camera BEFORE switching `activeSpaceId` so any
    // viewport flushed during the Space transition is always attributed to the outgoing Space.
    void flushView().catch(options.reportError);
    const currentGeneration = ++generation;
    const id = options.spaceId();
    const persisted = options.persistence() === "persisted";
    activeSpaceId = id;
    activePersisted = persisted;
    viewReadyForSpaceId = undefined;
    committedSnapshot = undefined;
    const cached = peekKnownView(id, persisted);
    if (cached.known) {
      commitDocument(id, cached.view);
      return;
    }
    // Skip duplicate `load_canvas_view_state` IPC while the Space projection is loading; the
    // projection response carries `canvasViewState` and `completeDeferredStart()` commits once.
    if (options.loading?.()) return;
    await resolveAndCommitView(id, persisted, currentGeneration);
  }

  async function completeDeferredStart() {
    if (viewReadyForSpaceId === activeSpaceId || options.loading?.()) return;
    await resolveAndCommitView(activeSpaceId, activePersisted, generation);
  }

  function seedInitialViewState(spaceId: string, viewport: CanvasViewport | null | undefined) {
    if (spaceId !== activeSpaceId || !activePersisted || viewport === undefined) return;
    canvasViewStateOperations.seed(activeSpaceId, viewport);
    if (viewReadyForSpaceId === activeSpaceId || options.loading?.()) return;
    const cached = canvasViewStateOperations.peek(activeSpaceId);
    if (cached.known) commitDocument(activeSpaceId, cached.view);
  }

  async function persist() {
    await options.ensurePersisted();
    activePersisted = options.persistence() === "persisted";
    synchronizeSnapshot();
  }

  function synchronizeSnapshot(snapshot = options.snapshot()) {
    if (!document.value || viewReadyForSpaceId !== activeSpaceId || snapshot === committedSnapshot) return;
    committedSnapshot = snapshot;
    document.value = projectStructureCanvasDocument(snapshot, document.value.viewport);
  }

  function documentChanged(next: CanvasDocumentV1) {
    if (viewReadyForSpaceId !== activeSpaceId) return;
    document.value = next;
  }

  function viewportChanged(viewport: CanvasDocumentV1["viewport"]) {
    if (viewReadyForSpaceId !== activeSpaceId) return;
    canvasViewStateOperations.remember(activeSpaceId, viewport);
    pendingView = {
      spaceId: activeSpaceId,
      viewport,
      persisted: activePersisted,
    };
    void scheduleViewSave();
  }

  async function flushView() {
    // Settle any active pan/wheel/animation gesture first so quitting the app or switching Spaces
    // mid-gesture never drops the user's latest zoom or position.
    if (viewReadyForSpaceId === activeSpaceId) options.flushLiveViewport?.();
    scheduleViewSave.cancel();
    const pending = pendingView;
    pendingView = undefined;
    if (pending?.persisted) await canvasViewStateOperations.save(pending.spaceId, pending.viewport);
    else await canvasViewStateOperations.settled();
  }

  function dispose() {
    generation += 1;
    detachSessionCommit();
    void flushView().catch(options.reportError);
    viewReadyForSpaceId = undefined;
    committedSnapshot = undefined;
  }

  return {
    completeDeferredStart,
    dispose,
    document,
    documentChanged,
    documentSpaceId,
    flushView,
    persist,
    seedInitialViewState,
    start,
    synchronizeSnapshot,
    viewportChanged,
  };
}
