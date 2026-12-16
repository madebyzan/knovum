import { useKeyModifier } from "@vueuse/core";
import type Konva from "konva";
import { onScopeDispose, shallowRef, watch, type Ref } from "vue";

import type { SpaceEditCommand } from "../../../../../shared/contracts/generated/spaces/SpaceEditCommand";
import type { SpaceEditSnapshot } from "../../../model/structure/schema/edit-snapshot";
import { createStructureIndex } from "../../../model/structure/structure-index";
import { isStructureNodeEffectivelyLocked } from "../../../model/structure/structure-queries";
import { sectionDropMoveCommand } from "../../../structure/section-drop-reparent";
import type { CanvasPoint, CanvasRect } from "../../core/contracts/canvas-editor-port";
import type { CanvasDirectManipulation } from "./canvas-gesture-session";
import type { CanvasGestureFeedback, CanvasSnapGuide } from "./canvas-snapping";
import { collectDragTranslationSets, createCanvasDragChannel } from "./drag-translation";
import {
  createGesturePreviewScheduler,
  type PendingStructurePreview,
} from "./gesture-preview-scheduler";
import type { GroupHandleTransform } from "./group-handle-transform";
import { createSectionFrameGesture } from "./section-frame-gesture";
import { captureStructureGesture } from "./structure-gesture-capture";
import {
  projectStructureGesture,
  structureGestureChangesLayout,
  type SectionResizeCorner,
  type StructureGestureCommand,
} from "./structure-gesture-preview";

interface StructureGestureOptions {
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

type CapturedStructureGesture = NonNullable<ReturnType<typeof captureStructureGesture>> & {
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

export function useStructureGestureSession(options: StructureGestureOptions) {
  const directManipulation = shallowRef<CanvasDirectManipulation>();
  const feedback = shallowRef<CanvasGestureFeedback>();
  const metaPressed = useKeyModifier("Meta");
  const controlPressed = useKeyModifier("Control");
  const dragChannel = createCanvasDragChannel();
  let active: CapturedStructureGesture | undefined;
  let command: StructureGestureCommand | undefined;
  let committing = false;
  let commitGeneration = 0;
  let commitSnapshot: SpaceEditSnapshot | undefined;
  let commitResizing: ReturnType<typeof createSectionFrameGesture> | undefined;
  let grabOffset: CanvasPoint | undefined;
  let lastRawDelta: CanvasPoint | undefined;
  let resizeGesture: ReturnType<typeof createSectionFrameGesture> | undefined;

  function applyFeedback(
    guides: CanvasGestureFeedback["guides"] | undefined,
    anchors?: CanvasGestureFeedback["anchors"],
  ) {
    if (guides === undefined) return;
    if (guides.length === 0 && !(anchors && anchors.length > 0)) {
      if (feedback.value !== undefined) feedback.value = undefined;
      return;
    }
    if (sameSnapGuides(feedback.value?.guides, guides) && sameSnapAnchors(feedback.value?.anchors, anchors)) {
      return;
    }
    feedback.value = anchors && anchors.length > 0 ? { guides, anchors } : { guides };
  }

  function applyPreview(next: PendingStructurePreview) {
    if (!active) return;
    if (next.command.kind === "structure.move") {
      dragChannel.update({
        structureNodeIds: active.movingStructureIds,
        nodeIds: active.movingNodeIds,
        dx: next.command.delta.x,
        dy: next.command.delta.y,
      });
    } else {
      options.preview.value = projectStructureGesture(active.snapshot, next.command);
    }
    applyFeedback(next.guides, next.anchors);
    if (next.dropDelta !== undefined && active.hasStationaryTargets) {
      options.previewDrop(active.roots, next.dropDelta);
    }
  }

  function resolveMoveDelta(delta: CanvasPoint) {
    if (!active) return;
    lastRawDelta = delta;
    const snappingEnabled = !metaPressed.value && !controlPressed.value;
    if (!snappingEnabled) active.resetSnap();
    const snapped = snappingEnabled
      ? active.snap(delta, options.zoom(), options.viewportRect?.())
      : { x: delta.x, y: delta.y, guides: [] as const, anchors: [] as const };
    const nextCommand: StructureGestureCommand = {
      kind: "structure.move",
      rootIds: active.roots,
      delta: { x: snapped.x, y: snapped.y },
    };
    command = nextCommand;
    applyPreview({
      command: nextCommand,
      guides: snapped.guides,
      anchors: snapped.anchors,
      dropDelta: { x: snapped.x, y: snapped.y },
    });
  }

  // Pressing or releasing Cmd/Ctrl mid-drag immediately updates snap feedback without waiting for pointer movement.
  watch([metaPressed, controlPressed], () => {
    if (!active || !lastRawDelta) return;
    active.resetSnap();
    resolveMoveDelta(lastRawDelta);
  });

  const scheduler = createGesturePreviewScheduler({
    onMoveDelta: resolveMoveDelta,
    onPreview: applyPreview,
  });

  function schedulePreview(
    next: StructureGestureCommand,
    extras?: { guides?: CanvasGestureFeedback["guides"]; dropDelta?: CanvasPoint },
  ) {
    if (!active) return;
    command = next;
    scheduler.schedulePreview({ command: next, ...extras });
  }

  function capture(
    structureNodeId: string,
    target: Konva.Node | undefined,
    kind: CanvasDirectManipulation,
  ): CapturedStructureGesture | undefined {
    if (committing) return undefined;
    if (active) cancel();
    const captured = captureStructureGesture({
      id: structureNodeId,
      target,
      snapshot: options.snapshot(),
      selectedIds: options.selectedRootIds(),
      boundsByNodeId: options.bounds(),
      viewportRect: options.viewportRect?.(),
    });
    if (!captured) return undefined;
    const moving = collectDragTranslationSets(captured.snapshot, captured.roots);
    directManipulation.value = kind;
    command = undefined;
    return {
      ...captured,
      movingStructureIds: moving.structureNodeIds,
      movingNodeIds: moving.nodeIds,
    };
  }

  function beginPointerMove(structureNodeId: string, startWorldPoint: CanvasPoint): boolean {
    active = capture(structureNodeId, undefined, "drag");
    if (!active) return false;
    grabOffset = { ...startWorldPoint };
    lastRawDelta = undefined;
    return true;
  }

  function movePointerTo(worldPoint: CanvasPoint) {
    if (!active || !grabOffset) return;
    const delta = { x: worldPoint.x - grabOffset.x, y: worldPoint.y - grabOffset.y };
    if (dragChannel.get() === undefined && !scheduler.isScheduled()) {
      resolveMoveDelta(delta);
      return;
    }
    scheduler.scheduleMove(delta);
  }

  function movePointerImmediate(worldPoint: CanvasPoint) {
    if (!active || !grabOffset) return;
    scheduler.cancel();
    resolveMoveDelta({ x: worldPoint.x - grabOffset.x, y: worldPoint.y - grabOffset.y });
  }

  function beginResize(
    structureNodeId: string,
    corner: SectionResizeCorner,
    target: Konva.Node,
    origin: CanvasPoint,
  ) {
    active = capture(structureNodeId, target, "transform");
    const layout = active?.snapshot.layouts.find(
      (candidate) => candidate.structureNodeId === structureNodeId,
    );
    if (active) {
      resizeGesture = createSectionFrameGesture({
        id: structureNodeId,
        corner,
        aspectLocked: layout?.kind === "section" && Boolean(layout.aspectLocked),
        target,
        origin,
        frame: options.bounds().get(structureNodeId)!,
      });
    }
  }

  function resize() {
    if (active && resizeGesture) schedulePreview(resizeGesture.command());
  }

  function beginTransform(structureNodeId: string, target: Konva.Node) {
    active = capture(structureNodeId, target, "transform");
  }

  function transform(input: GroupHandleTransform) {
    if (active) {
      schedulePreview({
        kind: "structure.transform",
        rootIds: active.roots,
        ...input,
        translation: { x: 0, y: 0 },
      });
    }
  }

  function completeCommitSettlement(snapshot: SpaceEditSnapshot) {
    settleResizingSafely(commitResizing, snapshot);
    commitResizing = undefined;
    commitSnapshot = undefined;
    committing = false;
    clear();
  }

  // Clear imperative drag offsets and preview synchronously in the exact microtask the store
  // commits the new `SpaceEditSnapshot`, before Vue's post-flush watchers paint — preventing
  // any 2x translation overshoot or 1-frame snap-back on drop.
  watch(
    () => options.snapshot(),
    (next) => {
      if (!committing || next === commitSnapshot) return;
      completeCommitSettlement(next);
    },
    { flush: "sync" },
  );

  async function finish() {
    if (!active) return;
    scheduler.flush();
    const finished = active;
    const final = command;
    const resizing = resizeGesture;
    active = undefined;
    resizeGesture = undefined;
    feedback.value = undefined;
    if (!final || !structureGestureChangesLayout(finished.snapshot, final)) {
      resizing?.cancel();
      finished.target?.position(finished.origin);
      return clear();
    }
    const generation = ++commitGeneration;
    committing = true;
    commitSnapshot = finished.snapshot;
    commitResizing = resizing;
    try {
      const persisted =
        final.kind === "structure.move"
          ? sectionDropMoveCommand(
              { snapshot: finished.snapshot, rootIds: final.rootIds, delta: final.delta },
              options.expandedSectionId(),
            )
          : final;
      await options.execute(persisted);
    } catch (error) {
      if (generation === commitGeneration) finished.target?.position(finished.origin);
      throw error;
    } finally {
      if (generation === commitGeneration && committing) {
        completeCommitSettlement(options.snapshot());
      }
    }
  }

  function clear() {
    scheduler.cancel();
    command = undefined;
    grabOffset = undefined;
    lastRawDelta = undefined;
    dragChannel.clear();
    options.preview.value = undefined;
    directManipulation.value = undefined;
    options.previewDrop([], undefined);
  }

  function cancel() {
    if (!active && !committing) return false;
    const cancelled = active;
    active = undefined;
    if (committing) {
      commitGeneration += 1;
      committing = false;
      commitSnapshot = undefined;
      commitResizing?.cancel();
      commitResizing = undefined;
    }
    resizeGesture?.cancel();
    resizeGesture = undefined;
    cancelled?.target?.stopDrag();
    if (cancelled) cancelled.target?.position(cancelled.origin);
    feedback.value = undefined;
    clear();
    return true;
  }

  async function nudge(delta: CanvasPoint) {
    const index = createStructureIndex(options.snapshot().structure);
    const rootIds = options.selectedRootIds().filter((id) => !isStructureNodeEffectivelyLocked(id, index));
    if (rootIds.length) await options.execute({ kind: "structure.move", rootIds, delta });
  }

  onScopeDispose(() => {
    cancel();
    dragChannel.dispose();
  });

  return {
    beginPointerMove,
    beginResize,
    beginTransform,
    cancel,
    directManipulation,
    dragChannel,
    feedback,
    finish,
    movePointerImmediate,
    movePointerTo,
    nudge,
    resize,
    transform,
  };
}
