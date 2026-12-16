import { useKeyModifier } from "@vueuse/core";
import type Konva from "konva";
import { onScopeDispose, shallowRef, watch } from "vue";

import type { CanvasPoint } from "../../core/contracts/canvas-editor-port";
import type { CanvasDirectManipulation } from "./canvas-gesture-session";
import type { CanvasGestureFeedback } from "./canvas-snapping";
import { createCanvasDragChannel } from "./drag-translation";
import {
  createGesturePreviewScheduler,
  type PendingStructurePreview,
} from "./gesture-preview-scheduler";
import type { GroupHandleTransform } from "./group-handle-transform";
import { createSectionFrameGesture } from "./section-frame-gesture";
import {
  captureStructureGestureWithSets,
  createStructureGestureCommitter,
  resolveNextSnapFeedback,
  resolveUnlockedNudgeCommand,
  type CapturedStructureGesture,
  type StructureGestureOptions,
} from "./structure-gesture-lifecycle";
import {
  projectStructureGesture,
  structureGestureChangesLayout,
  type SectionResizeCorner,
  type StructureGestureCommand,
} from "./structure-gesture-preview";

export function useStructureGestureSession(options: StructureGestureOptions) {
  const directManipulation = shallowRef<CanvasDirectManipulation>();
  const feedback = shallowRef<CanvasGestureFeedback>();
  const metaPressed = useKeyModifier("Meta");
  const controlPressed = useKeyModifier("Control");
  const dragChannel = createCanvasDragChannel();
  let active: CapturedStructureGesture | undefined;
  let command: StructureGestureCommand | undefined;
  let grabOffset: CanvasPoint | undefined;
  let lastRawDelta: CanvasPoint | undefined;
  let resizeGesture: ReturnType<typeof createSectionFrameGesture> | undefined;

  const committer = createStructureGestureCommitter({
    snapshot: options.snapshot,
    expandedSectionId: options.expandedSectionId,
    execute: options.execute,
    onSettled: clear,
  });

  function applyFeedback(
    guides: CanvasGestureFeedback["guides"] | undefined,
    anchors?: CanvasGestureFeedback["anchors"],
  ) {
    const next = resolveNextSnapFeedback(feedback.value, guides, anchors);
    if (next.changed) feedback.value = next.value;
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
    if (committer.isCommitting()) return undefined;
    if (active) cancel();
    const captured = captureStructureGestureWithSets({
      id: structureNodeId,
      target,
      snapshot: options.snapshot(),
      selectedIds: options.selectedRootIds(),
      boundsByNodeId: options.bounds(),
      viewportRect: options.viewportRect?.(),
    });
    if (!captured) return undefined;
    directManipulation.value = kind;
    command = undefined;
    return captured;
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
    if (dragChannel.get() === undefined && !scheduler.isScheduled()) return resolveMoveDelta(delta);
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
    const layout = active?.snapshot.layouts.find((item) => item.structureNodeId === structureNodeId);
    if (!active) return;
    resizeGesture = createSectionFrameGesture({
      id: structureNodeId,
      corner,
      aspectLocked: layout?.kind === "section" && Boolean(layout.aspectLocked),
      target,
      origin,
      frame: options.bounds().get(structureNodeId)!,
    });
  }

  const resize = () => active && resizeGesture && schedulePreview(resizeGesture.command());
  const beginTransform = (id: string, target: Konva.Node) => {
    active = capture(id, target, "transform");
  };
  const transform = (input: GroupHandleTransform) => {
    if (!active) return;
    schedulePreview({
      kind: "structure.transform",
      rootIds: active.roots,
      ...input,
      translation: { x: 0, y: 0 },
    });
  };

  watch(options.snapshot, committer.onSnapshotChanged, { flush: "sync" });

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
    await committer.commit(finished, final, resizing);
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
    if (!active && !committer.isCommitting()) return false;
    const cancelled = active;
    active = undefined;
    committer.cancel();
    resizeGesture?.cancel();
    resizeGesture = undefined;
    cancelled?.target?.stopDrag();
    if (cancelled) cancelled.target?.position(cancelled.origin);
    feedback.value = undefined;
    clear();
    return true;
  }

  async function nudge(delta: CanvasPoint) {
    const cmd = resolveUnlockedNudgeCommand(options.snapshot(), options.selectedRootIds(), delta);
    if (cmd) await options.execute(cmd);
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
