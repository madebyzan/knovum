import type Konva from "konva";
import type { Ref } from "vue";

import type { SpaceEditCommand } from "../../../../../shared/contracts/generated/spaces/SpaceEditCommand";
import type { SpaceEditSnapshot } from "../../../model/structure/schema/edit-snapshot";
import { createStructureIndex } from "../../../model/structure/structure-index";
import { isStructureNodeEffectivelyLocked } from "../../../model/structure/structure-queries";
import { sectionDropMoveCommand } from "../../../structure/section-drop-reparent";
import type { CanvasPoint, CanvasRect } from "../../core/contracts/canvas-editor-port";
import type { CanvasGestureFeedback, CanvasSnapGuide } from "./canvas-snapping";
import { collectDragTranslationSets } from "./drag-translation";
import type { createSectionFrameGesture } from "./section-frame-gesture";
import { captureStructureGesture } from "./structure-gesture-capture";
import type { StructureGestureCommand } from "./structure-gesture-preview";

export interface StructureGestureOptions {
  snapshot(): SpaceEditSnapshot;
  selectedRootIds(): readonly string[];
  bounds(): ReadonlyMap<string, CanvasRect>;
  execute(command: SpaceEditCommand): Promise<unknown>;
  preview: Ref<SpaceEditSnapshot | undefined>;
  previewDrop(rootIds: readonly string[], delta: CanvasPoint | undefined): void;
  expandedSectionId(): string | undefined;
  viewportRect?: () => CanvasRect;
  zoom(): number;
}

export type CapturedStructureGesture = NonNullable<ReturnType<typeof captureStructureGesture>> & {
  movingStructureIds: ReadonlySet<string>;
  movingNodeIds: ReadonlySet<string>;
};

function sameSnapGuide(left: CanvasSnapGuide, right: CanvasSnapGuide): boolean {
  if (left.kind !== right.kind) return false;
  if (left.band?.[0] !== right.band?.[0] || left.band?.[1] !== right.band?.[1]) return false;
  if (left.points.length !== right.points.length) return false;
  return left.points.every((point, index) => point === right.points[index]);
}

function sameSnapGuides(
  left: readonly CanvasSnapGuide[] | undefined,
  right: readonly CanvasSnapGuide[],
): boolean {
  if (!left || left.length !== right.length) return false;
  return left.every((guide, index) => sameSnapGuide(guide, right[index]!));
}

function sameSnapAnchors(
  left: CanvasGestureFeedback["anchors"],
  right: CanvasGestureFeedback["anchors"],
): boolean {
  const a = left ?? [];
  const b = right ?? [];
  if (a.length !== b.length) return false;
  return a.every((anchor, index) => anchor.x === b[index]!.x && anchor.y === b[index]!.y);
}

function buildSnapFeedback(
  guides: readonly CanvasSnapGuide[],
  anchors: CanvasGestureFeedback["anchors"],
): CanvasGestureFeedback | undefined {
  const nextAnchors = anchors?.length ? anchors : undefined;
  if (guides.length === 0 && !nextAnchors) return undefined;
  return nextAnchors ? { guides, anchors: nextAnchors } : { guides };
}

export function resolveNextSnapFeedback(
  current: CanvasGestureFeedback | undefined,
  guides: CanvasGestureFeedback["guides"] | undefined,
  anchors?: CanvasGestureFeedback["anchors"],
): { changed: boolean; value: CanvasGestureFeedback | undefined } {
  if (guides === undefined) return { changed: false, value: current };
  const next = buildSnapFeedback(guides, anchors);
  if (!next) return { changed: current !== undefined, value: undefined };
  if (sameSnapGuides(current?.guides, next.guides) && sameSnapAnchors(current?.anchors, next.anchors)) {
    return { changed: false, value: current };
  }
  return { changed: true, value: next };
}

function settleResizingSafely(
  resizing: ReturnType<typeof createSectionFrameGesture> | undefined,
  snapshot: SpaceEditSnapshot,
) {
  if (!resizing) return;
  try {
    resizing.settle(snapshot);
  } catch {
    resizing.cancel();
  }
}

export function captureStructureGestureWithSets(input: {
  id: string;
  target: Konva.Node | undefined;
  snapshot: SpaceEditSnapshot;
  selectedIds: readonly string[];
  boundsByNodeId: ReadonlyMap<string, CanvasRect>;
  viewportRect?: CanvasRect | undefined;
}): CapturedStructureGesture | undefined {
  const { viewportRect, ...rest } = input;
  const captured = captureStructureGesture(viewportRect ? { ...rest, viewportRect } : rest);
  if (!captured) return undefined;
  const moving = collectDragTranslationSets(captured.snapshot, captured.roots);
  return {
    ...captured,
    movingStructureIds: moving.structureNodeIds,
    movingNodeIds: moving.nodeIds,
  };
}

export function resolveUnlockedNudgeCommand(
  snapshot: SpaceEditSnapshot,
  selectedRootIds: readonly string[],
  delta: CanvasPoint,
): SpaceEditCommand | undefined {
  const index = createStructureIndex(snapshot.structure);
  const rootIds = selectedRootIds.filter((id) => !isStructureNodeEffectivelyLocked(id, index));
  return rootIds.length ? { kind: "structure.move", rootIds, delta } : undefined;
}

export function createStructureGestureCommitter(deps: {
  snapshot(): SpaceEditSnapshot;
  expandedSectionId(): string | undefined;
  execute(command: SpaceEditCommand): Promise<unknown>;
  onSettled(): void;
}) {
  let committing = false;
  let generation = 0;
  let commitSnapshot: SpaceEditSnapshot | undefined;
  let commitResizing: ReturnType<typeof createSectionFrameGesture> | undefined;

  function settle(snapshot: SpaceEditSnapshot) {
    settleResizingSafely(commitResizing, snapshot);
    commitResizing = undefined;
    commitSnapshot = undefined;
    committing = false;
    deps.onSettled();
  }

  return {
    isCommitting: () => committing,
    onSnapshotChanged(next: SpaceEditSnapshot) {
      if (!committing || next === commitSnapshot) return;
      settle(next);
    },
    cancel() {
      if (!committing) return;
      generation += 1;
      committing = false;
      commitSnapshot = undefined;
      commitResizing?.cancel();
      commitResizing = undefined;
    },
    async commit(
      finished: CapturedStructureGesture,
      final: StructureGestureCommand,
      resizing: ReturnType<typeof createSectionFrameGesture> | undefined,
    ) {
      const currentGeneration = ++generation;
      committing = true;
      commitSnapshot = finished.snapshot;
      commitResizing = resizing;
      try {
        const persisted =
          final.kind === "structure.move"
            ? sectionDropMoveCommand(
                { snapshot: finished.snapshot, rootIds: final.rootIds, delta: final.delta },
                deps.expandedSectionId(),
              )
            : final;
        await deps.execute(persisted);
      } catch (error) {
        if (currentGeneration === generation) finished.target?.position(finished.origin);
        throw error;
      } finally {
        if (currentGeneration === generation && committing) settle(deps.snapshot());
      }
    },
  };
}
