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
  initialViewState?: () => CanvasViewport | null | undefined;
  /** True while the active Space projection (which bundles canvasViewState) is still loading. */
  loading?: () => boolean;
}

/**
 * Keeps only an ephemeral Konva adapter document for the single mounted canvas stage.
 * Structure/Layout and camera persist separately; switching Spaces swaps `document` and
 * `documentSpaceId` atomically in-place without tearing down or reallocating the Konva stage.
 */
export function useCanvasDocumentSession(options: CanvasDocumentSessionOptions) {
  const document = shallowRef<CanvasDocumentV1>();
  const documentSpaceId = shallowRef<string>(options.spaceId());
  let activeSpaceId = options.spaceId();
  let activePersisted = options.persistence() === "persisted";
  let viewReadyForSpaceId: string | undefined;
  let userMovedInActiveSpace = false;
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
    viewReadyForSpaceId = id;
    documentSpaceId.value = id;
    document.value = projectStructureCanvasDocument(options.snapshot(), viewport ?? undefined);
  }

  async function resolveAndCommitView(id: string, persisted: boolean, currentGeneration: number) {
    if (persisted) canvasViewStateOperations.seed(id, options.initialViewState?.());
    const cached = persisted ? canvasViewStateOperations.peek(id) : { known: true as const, view: null };
    if (cached.known) {
      commitDocument(id, cached.view);
      return;
    }
    const storedView = await canvasViewStateOperations.load(id);
    if (currentGeneration !== generation) return;
    commitDocument(id, storedView);
  }

  async function start() {
    // Flush the outgoing space's pending camera BEFORE switching `activeSpaceId` so any
    // viewport flushed during the Space transition is always attributed to the outgoing Space.
    void flushView().catch(options.reportError);
    const currentGeneration = ++generation;
    const id = options.spaceId();
    const persisted = options.persistence() === "persisted";
    activeSpaceId = id;
    activePersisted = persisted;
    viewReadyForSpaceId = undefined;
    userMovedInActiveSpace = false;
    if (persisted) canvasViewStateOperations.seed(id, options.initialViewState?.());
    const cached = persisted ? canvasViewStateOperations.peek(id) : { known: true as const, view: null };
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

  function seedInitialViewState(viewport: CanvasViewport | null | undefined) {
    if (!activePersisted || viewport === undefined) return;
    canvasViewStateOperations.seed(activeSpaceId, viewport);
    if (viewReadyForSpaceId !== activeSpaceId && !options.loading?.()) {
      commitDocument(activeSpaceId, viewport);
      return;
    }
    if (viewport && viewReadyForSpaceId === activeSpaceId && !userMovedInActiveSpace) {
      document.value = projectStructureCanvasDocument(options.snapshot(), viewport);
    }
  }

  async function persist() {
    await options.ensurePersisted();
    activePersisted = options.persistence() === "persisted";
    synchronizeSnapshot();
  }

  function synchronizeSnapshot(snapshot = options.snapshot()) {
    if (!document.value || viewReadyForSpaceId !== activeSpaceId) return;
    document.value = projectStructureCanvasDocument(snapshot, document.value.viewport);
  }

  function documentChanged(next: CanvasDocumentV1) {
    if (viewReadyForSpaceId !== activeSpaceId) return;
    document.value = next;
  }

  function viewportChanged(viewport: CanvasDocumentV1["viewport"]) {
    if (viewReadyForSpaceId !== activeSpaceId) return;
    userMovedInActiveSpace = true;
    pendingView = {
      spaceId: activeSpaceId,
      viewport,
      persisted: activePersisted,
    };
    void scheduleViewSave();
  }

  async function flushView() {
    scheduleViewSave.cancel();
    const pending = pendingView;
    pendingView = undefined;
    if (pending?.persisted) await canvasViewStateOperations.save(pending.spaceId, pending.viewport);
    else await canvasViewStateOperations.settled();
  }

  function dispose() {
    generation += 1;
    viewReadyForSpaceId = undefined;
    detachSessionCommit();
    void flushView().catch(options.reportError);
  }

  return {
    completeDeferredStart,
    dispose,
    document,
    documentChanged,
    documentSpaceId,
    persist,
    seedInitialViewState,
    start,
    synchronizeSnapshot,
    viewportChanged,
  };
}
