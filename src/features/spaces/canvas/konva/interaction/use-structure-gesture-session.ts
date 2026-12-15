import { useRafFn } from "@vueuse/core";
import type Konva from "konva";
import { nextTick, onScopeDispose, shallowRef, type Ref } from "vue";

import type { SpaceEditCommand } from "../../../../../shared/contracts/generated/spaces/SpaceEditCommand";
import type { SpaceEditSnapshot } from "../../../model/structure/schema/edit-snapshot";
import { createStructureIndex } from "../../../model/structure/structure-index";
import { isStructureNodeEffectivelyLocked } from "../../../model/structure/structure-queries";
import { sectionDropMoveCommand } from "../../../structure/section-drop-reparent";
import type { CanvasPoint, CanvasRect } from "../../core/contracts/canvas-editor-port";
import type { CanvasDirectManipulation } from "./canvas-gesture-session";
import type { CanvasGestureFeedback } from "./canvas-snapping";
import { collectDragTranslationSets, type CanvasDragTranslation } from "./drag-translation";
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
  zoom(): number;
}

type CapturedStructureGesture = NonNullable<ReturnType<typeof captureStructureGesture>> & {
  movingStructureIds: ReadonlySet<string>;
  movingNodeIds: ReadonlySet<string>;
};

export function useStructureGestureSession(options: StructureGestureOptions) {
  const directManipulation = shallowRef<CanvasDirectManipulation>();
  const feedback = shallowRef<CanvasGestureFeedback>();
  const dragTranslation = shallowRef<CanvasDragTranslation>();
  let active: CapturedStructureGesture | undefined;
  let command: StructureGestureCommand | undefined;
  let committing = false;
  let grabOffset: CanvasPoint | undefined;
  let pendingPreview:
    | {
        command: StructureGestureCommand;
        guides?: CanvasGestureFeedback["guides"];
        dropDelta?: CanvasPoint;
      }
    | undefined;

  function applyPreview(next: NonNullable<typeof pendingPreview>) {
    if (!active) return;
    if (next.command.kind === "structure.move") {
      // Zero-rebuild translation path: publish only (dx, dy) so scene projections, RBush spatial
      // indexes, and 2048px overview tiles never rebuild mid-drag.
      dragTranslation.value = {
        structureNodeIds: active.movingStructureIds,
        nodeIds: active.movingNodeIds,
        dx: next.command.delta.x,
        dy: next.command.delta.y,
      };
    } else {
      options.preview.value = projectStructureGesture(active.snapshot, next.command);
    }
    if (next.guides !== undefined) feedback.value = { guides: next.guides };
    if (next.dropDelta !== undefined && active.hasStationaryTargets) {
      options.previewDrop(active.roots, next.dropDelta);
    }
  }

  const previewRaf = useRafFn(flushPendingPreview, { immediate: false, once: true });

  function cancelPendingPreview() {
    previewRaf.pause();
    pendingPreview = undefined;
  }

  function flushPendingPreview() {
    previewRaf.pause();
    const next = pendingPreview;
    pendingPreview = undefined;
    if (next) applyPreview(next);
  }

  function schedulePreview(
    next: StructureGestureCommand,
    extras?: { guides?: CanvasGestureFeedback["guides"]; dropDelta?: CanvasPoint },
  ) {
    if (!active) return;
    command = next;
    const entry = { command: next, ...extras };
    // Leading-edge apply keeps the first move instantaneous, then coalesces burst moves to 1/frame.
    if (!previewRaf.isActive.value) {
      applyPreview(entry);
      previewRaf.resume();
    } else {
      pendingPreview = entry;
    }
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

  function beginMove(structureNodeId: string, target: Konva.Node): boolean {
    active = capture(structureNodeId, target, "drag");
    if (!active) return false;
    const point = target.getParent()!.getRelativePointerPosition()!;
    grabOffset = { x: point.x - target.x(), y: point.y - target.y() };
    return true;
  }

  function beginPointerMove(structureNodeId: string, startWorldPoint: CanvasPoint): boolean {
    active = capture(structureNodeId, undefined, "drag");
    if (!active) return false;
    grabOffset = { ...startWorldPoint };
    return true;
  }

  function move() {
    if (!active?.target) return;
    const point = active.target.getParent()!.getRelativePointerPosition()!;
    const delta = {
      x: point.x - grabOffset!.x - active.origin.x,
      y: point.y - grabOffset!.y - active.origin.y,
    };
    const snapped = active.snap(delta, options.zoom());
    active.target.position({ x: active.origin.x + snapped.x, y: active.origin.y + snapped.y });
    schedulePreview(
      { kind: "structure.move", rootIds: active.roots, delta: { x: snapped.x, y: snapped.y } },
      { guides: snapped.guides, dropDelta: { x: snapped.x, y: snapped.y } },
    );
  }

  function movePointerTo(worldPoint: CanvasPoint) {
    if (!active || !grabOffset) return;
    const delta = { x: worldPoint.x - grabOffset.x, y: worldPoint.y - grabOffset.y };
    const snapped = active.snap(delta, options.zoom());
    schedulePreview(
      { kind: "structure.move", rootIds: active.roots, delta: { x: snapped.x, y: snapped.y } },
      { guides: snapped.guides, dropDelta: { x: snapped.x, y: snapped.y } },
    );
  }

  let resizeGesture: ReturnType<typeof createSectionFrameGesture> | undefined;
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
    if (active)
      resizeGesture = createSectionFrameGesture({
        id: structureNodeId,
        corner,
        aspectLocked: layout?.kind === "section" && Boolean(layout.aspectLocked),
        target,
        origin,
        frame: options.bounds().get(structureNodeId)!,
      });
  }

  function resize() {
    if (active && resizeGesture) schedulePreview(resizeGesture.command());
  }

  function beginTransform(structureNodeId: string, target: Konva.Node) {
    active = capture(structureNodeId, target, "transform");
  }

  function transform(input: GroupHandleTransform) {
    if (active)
      schedulePreview({
        kind: "structure.transform",
        rootIds: active.roots,
        ...input,
        translation: { x: 0, y: 0 },
      });
  }

  async function finish() {
    if (!active) return;
    flushPendingPreview();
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
    committing = true;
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
      finished.target?.position(finished.origin);
      throw error;
    } finally {
      await nextTick();
      resizing?.settle(options.snapshot());
      committing = false;
      clear();
    }
  }

  function clear() {
    cancelPendingPreview();
    command = undefined;
    grabOffset = undefined;
    dragTranslation.value = undefined;
    options.preview.value = undefined;
    directManipulation.value = undefined;
    options.previewDrop([], undefined);
  }

  function cancel() {
    if (!active) return false;
    const cancelled = active;
    active = undefined;
    resizeGesture?.cancel();
    resizeGesture = undefined;
    cancelled.target?.stopDrag();
    cancelled.target?.position(cancelled.origin);
    feedback.value = undefined;
    clear();
    return true;
  }

  async function nudge(delta: CanvasPoint) {
    const index = createStructureIndex(options.snapshot().structure);
    const rootIds = options.selectedRootIds().filter((id) => !isStructureNodeEffectivelyLocked(id, index));
    if (rootIds.length) await options.execute({ kind: "structure.move", rootIds, delta });
  }

  onScopeDispose(cancel);
  return {
    beginMove,
    beginPointerMove,
    beginResize,
    beginTransform,
    cancel,
    directManipulation,
    dragTranslation,
    feedback,
    finish,
    move,
    movePointerTo,
    nudge,
    resize,
    transform,
  };
}
