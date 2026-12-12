import { shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

import { drawRemovalMask } from "../../../derivation/image-removal-preview";
import type { ImagePixelRect } from "../../../model/media/image-edit";
import type { ImageCanvasSize } from "../../canvas-image-renderer";
import { imageCanvasHit } from "./image-canvas-hit";

interface ImageBrushSession {
  canDraw: boolean;
  remainingPoints: number;
  brushDiameter: number;
  addStroke: (points: number[]) => void;
}

interface ImageRemovalStrokeInput {
  session: ImageBrushSession;
  canvas: MaybeRefOrGetter<HTMLCanvasElement | null>;
  size: MaybeRefOrGetter<ImageCanvasSize>;
  rect: MaybeRefOrGetter<ImagePixelRect | undefined>;
  enabled: MaybeRefOrGetter<boolean>;
  frameRotation: MaybeRefOrGetter<number>;
  redraw: () => void;
}

export function useImageRemovalStrokes(input: ImageRemovalStrokeInput) {
  const session = input.session;
  const draftStroke = shallowRef<number[]>();
  const cursor = shallowRef<{ x: number; y: number }>();
  const pointerId = shallowRef<number>();

  function position(event: PointerEvent) {
    return imageCanvasHit({
      canvas: toValue(input.canvas),
      size: toValue(input.size),
      rect: toValue(input.rect),
      rotation: toValue(input.frameRotation),
      event,
    });
  }

  function begin(event: PointerEvent) {
    if (!toValue(input.enabled) || !session.canDraw || pointerId.value !== undefined) return;
    const hit = position(event);
    if (!hit) return;
    event.preventDefault();
    toValue(input.canvas)?.setPointerCapture(event.pointerId);
    pointerId.value = event.pointerId;
    draftStroke.value = hit.point;
    input.redraw();
  }

  function move(event: PointerEvent) {
    if (pointerId.value !== undefined && pointerId.value !== event.pointerId) return;
    const hit = position(event);
    cursor.value = hit ? { x: hit.x, y: hit.y } : undefined;
    const draft = draftStroke.value;
    if (!draft || !hit || draft.length / 2 >= session.remainingPoints) return;
    event.preventDefault();
    const last = draft.length - 2;
    if (Math.hypot(hit.point[0]! - draft[last]!, hit.point[1]! - draft[last + 1]!) < 0.002) return;
    draft.push(...hit.point);
    input.redraw();
  }

  function commit(event: PointerEvent) {
    if (pointerId.value !== event.pointerId) return;
    move(event);
    pointerId.value = undefined;
    const points = draftStroke.value;
    draftStroke.value = undefined;
    if (!points) return;
    session.addStroke(points.length === 2 ? [...points, ...points] : points);
  }

  function cancel(event: PointerEvent) {
    if (pointerId.value !== event.pointerId) return;
    pointerId.value = undefined;
    draftStroke.value = undefined;
    input.redraw();
  }

  watch(
    () => toValue(input.enabled),
    (enabled) => {
      if (!enabled) {
        cursor.value = undefined;
        draftStroke.value = undefined;
        pointerId.value = undefined;
      }
      input.redraw();
    },
  );

  function drawOverlay(
    context: CanvasRenderingContext2D,
    rect: ImagePixelRect,
    scale: number,
    strokes: readonly { diameter: number; points: readonly number[] }[],
  ) {
    if (!toValue(input.enabled)) return;
    drawRemovalMask(
      context,
      rect,
      scale,
      draftStroke.value
        ? [...strokes, { diameter: session.brushDiameter, points: draftStroke.value }]
        : strokes,
    );
  }

  return {
    draftStroke,
    cursor,
    begin,
    move,
    commit,
    cancel,
    drawOverlay,
    leave: () => (cursor.value = undefined),
  };
}
