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
}

/**
 * Keeps only an ephemeral Konva adapter document for the single mounted canvas stage.
 * Structure/Layout and camera persist separately; switching Spaces swaps `document` in-place
 * without tearing down or reallocating the Konva stage.
 */
export function useCanvasDocumentSession(options: CanvasDocumentSessionOptions) {
  const document = shallowRef<CanvasDocumentV1>();
  let activeSpaceId = options.spaceId();
  let activePersisted = options.persistence() === "persisted";
  let pendingView:
    | { spaceId: string; viewport: CanvasDocumentV1["viewport"]; persisted: boolean }
    | undefined;
  let generation = 0;
  const scheduleViewSave = useDebounceFn(() => void flushView().catch(options.reportError), 250);
  const detachSessionCommit = registerSpaceSessionParticipant({
    commit: flushView,
    phase: "persistence",
  });

  async function start() {
    // Flush the outgoing space's pending camera BEFORE switching `activeSpaceId` so any
    // viewport flushed during the Space transition is always attributed to the outgoing Space.
    void flushView().catch(options.reportError);
    const currentGeneration = ++generation;
    const id = options.spaceId();
    const persisted = options.persistence() === "persisted";
    activeSpaceId = id;
    activePersisted = persisted;
    if (persisted) canvasViewStateOperations.seed(id, options.initialViewState?.());
    const cached = persisted ? canvasViewStateOperations.peek(id) : { known: true as const, view: null };
    if (cached.known) {
      document.value = projectStructureCanvasDocument(options.snapshot(), cached.view ?? undefined);
      return;
    }
    const storedView = await canvasViewStateOperations.load(id);
    if (currentGeneration !== generation) return;
    document.value = projectStructureCanvasDocument(options.snapshot(), storedView ?? undefined);
  }

  async function persist() {
    await options.ensurePersisted();
    activePersisted = options.persistence() === "persisted";
    synchronizeSnapshot();
  }

  function synchronizeSnapshot(snapshot = options.snapshot()) {
    if (!document.value) return;
    document.value = projectStructureCanvasDocument(snapshot, document.value.viewport);
  }

  function documentChanged(next: CanvasDocumentV1) {
    document.value = next;
  }

  function viewportChanged(viewport: CanvasDocumentV1["viewport"]) {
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
    detachSessionCommit();
    void flushView().catch(options.reportError);
  }

  return {
    dispose,
    document,
    documentChanged,
    persist,
    start,
    synchronizeSnapshot,
    viewportChanged,
  };
}
