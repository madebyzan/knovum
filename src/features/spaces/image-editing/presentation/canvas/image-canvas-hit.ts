import { viewportToLocalPoint } from "../../../canvas/core/viewport-to-local-point";
import type { ImagePixelRect } from "../../../model/media/image-edit";
import type { ImageCanvasSize } from "../../canvas-image-renderer";

interface ImageCanvasHitInput {
  canvas: HTMLCanvasElement | null;
  size: ImageCanvasSize;
  rect: ImagePixelRect | undefined;
  rotation: number;
  event: PointerEvent;
}

export function imageCanvasHit({ canvas, size, rect, rotation, event }: ImageCanvasHitInput) {
  if (!canvas || !rect) return;
  const local = viewportToLocalPoint(canvas, event.clientX, event.clientY, rotation);
  const x = (local.x * size.width) / canvas.offsetWidth;
  const y = (local.y * size.height) / canvas.offsetHeight;
  if (x < rect.left || x > rect.left + rect.width || y < rect.top || y > rect.top + rect.height) return;
  return { x, y, point: [(x - rect.left) / rect.width, (y - rect.top) / rect.height] as [number, number] };
}
