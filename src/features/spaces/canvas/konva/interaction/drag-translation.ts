import { shallowRef, type ShallowRef } from "vue";

import type { SpaceEditSnapshot } from "../../../model/structure/schema/edit-snapshot";
import { createStructureIndex } from "../../../model/structure/structure-index";

/**
 * Identifies the structure and content node sets participating in an active translation drag.
 * Computed once at drag start; never changes per pointermove frame.
 */
export interface CanvasDragSession {
  /** All structure node IDs (sections, groups, content wrappers) moving with this drag. */
  readonly structureNodeIds: ReadonlySet<string>;
  /** All content node IDs moving with this drag. */
  readonly nodeIds: ReadonlySet<string>;
}

/**
 * Lightweight GPU-layer translation state for an active `structure.move` drag.
 *
 * Instead of cloning the entire `SpaceEditSnapshot` and rebuilding RBush spatial indexes +
 * overview tiles on every pointermove frame, translation drags compute the moving
 * structure/content ID sets once at drag start and publish only `(dx, dy)` per frame.
 */
export interface CanvasDragTranslation extends CanvasDragSession {
  readonly dx: number;
  readonly dy: number;
}

type CanvasDragObserver = (translation: CanvasDragTranslation | undefined) => void;

/**
 * Imperative drag-translation channel, mirroring `CanvasCamera`.
 *
 * Deliberately kept outside Vue reactivity for per-frame `(dx, dy)` updates:
 * - Reactive consumers subscribe only to `activeSession` (changes twice per drag: start & end).
 * - High-frequency consumers (`useCanvasOverviewLayer`, `CanvasDomOverlay`,
 *   `CanvasStructureSectionsLayer`, `CanvasStructureInteractionLayer`, `CanvasRelationsLayer`)
 *   subscribe via `observe(listener)` and apply GPU/Konva transforms imperatively with zero Vue
 *   VNode diffs per pointermove frame.
 */
export interface CanvasDragChannel {
  /** Current live drag translation, or `undefined` when no translation drag is active. */
  get(): CanvasDragTranslation | undefined;
  /** Reactive session lifecycle (set on drag start, cleared on drag end/cancel; never fires per frame). */
  readonly activeSession: Readonly<ShallowRef<CanvasDragSession | undefined>>;
  /** Publishes a new `(dx, dy)` frame imperatively to all observers without triggering Vue re-renders. */
  update(translation: CanvasDragTranslation): void;
  /** Ends the active drag session and notifies all observers with `undefined`. */
  clear(): void;
  /** Subscribes to imperative drag start, per-frame `(dx, dy)`, and end (`undefined`) notifications. */
  observe(observer: CanvasDragObserver): () => void;
  dispose(): void;
}

function sameSession(left: CanvasDragSession | undefined, right: CanvasDragSession): boolean {
  return (
    left !== undefined &&
    left.nodeIds === right.nodeIds &&
    left.structureNodeIds === right.structureNodeIds
  );
}

function sameTranslation(
  left: CanvasDragTranslation | undefined,
  right: CanvasDragTranslation,
): boolean {
  return sameSession(left, right) && left!.dx === right.dx && left!.dy === right.dy;
}

export function createCanvasDragChannel(): CanvasDragChannel {
  let current: CanvasDragTranslation | undefined;
  const activeSession = shallowRef<CanvasDragSession | undefined>();
  const observers = new Set<CanvasDragObserver>();

  return {
    get: () => current,
    activeSession,
    update(translation) {
      if (sameTranslation(current, translation)) return;
      if (!sameSession(activeSession.value, translation)) {
        activeSession.value = {
          structureNodeIds: translation.structureNodeIds,
          nodeIds: translation.nodeIds,
        };
      }
      current = translation;
      for (const observer of observers) observer(current);
    },
    clear() {
      if (current === undefined && activeSession.value === undefined) return;
      current = undefined;
      activeSession.value = undefined;
      for (const observer of observers) observer(undefined);
    },
    observe(observer) {
      observers.add(observer);
      return () => observers.delete(observer);
    },
    dispose() {
      current = undefined;
      activeSession.value = undefined;
      observers.clear();
    },
  };
}

export function collectDragTranslationSets(
  snapshot: SpaceEditSnapshot,
  rootIds: readonly string[],
): CanvasDragSession {
  const index = createStructureIndex(snapshot.structure);
  const structureNodeIds = new Set<string>();
  const nodeIds = new Set<string>();
  const stack = [...rootIds];

  while (stack.length > 0) {
    const id = stack.pop()!;
    if (structureNodeIds.has(id)) continue;
    const structureNode = index.structureById.get(id);
    if (!structureNode) continue;
    structureNodeIds.add(id);
    if (structureNode.kind === "content") {
      nodeIds.add(structureNode.nodeId);
    }
    const children = index.childrenByParent.get(id);
    if (children) {
      for (const child of children) stack.push(child.id);
    }
  }

  return { structureNodeIds, nodeIds };
}
