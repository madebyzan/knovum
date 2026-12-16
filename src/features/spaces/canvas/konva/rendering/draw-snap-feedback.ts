import type { CanvasPalette } from "../../host/use-canvas-palette";
import type { CanvasGestureFeedback, CanvasSnapGuide } from "../interaction/canvas-snapping";

const ANCHOR_HALF_PX = 3;
const TICK_HALF_PX = 3.5;
const PILL_HEIGHT_PX = 15;
const PILL_FONT_SIZE_PX = 9.5;
const PILL_RADIUS_PX = 3.5;

interface RectBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Imperatively paints all alignment hairlines, spacing corridors/rulers/pills, and `×` intersection
 * anchors onto a single Konva Shape's Canvas2D context — zero vue-konva VNode churn on drag frames.
 */
export function drawCanvasSnapFeedback(
  ctx: CanvasRenderingContext2D,
  feedback: CanvasGestureFeedback | undefined,
  palette: CanvasPalette,
  zoom: number,
) {
  if (!feedback) return;
  const { guides, anchors } = feedback;
  if (guides.length === 0 && !(anchors && anchors.length > 0)) return;

  const safeZoom = Math.max(zoom, 0.01);
  const guideColor = palette.guide ?? palette.measurement;

  ctx.save();
  drawSpacingCorridors(ctx, guides, guideColor);
  drawAlignmentHairlines(ctx, guides, guideColor, safeZoom);
  drawSpacingRulers({ ctx, guides, guideColor, palette, zoom: safeZoom });
  if (anchors && anchors.length > 0) {
    drawAnchorCrosses(ctx, anchors, guideColor, safeZoom);
  }
  ctx.restore();
}

function spacingCorridorRect(guide: CanvasSnapGuide): RectBox | undefined {
  if (guide.kind !== "spacing" || !guide.band) return undefined;
  const [x1, y1, x2, y2] = guide.points;
  const horizontal = y1 === y2;
  const x = horizontal ? Math.min(x1, x2) : guide.band[0];
  const y = horizontal ? guide.band[0] : Math.min(y1, y2);
  const width = horizontal ? Math.abs(x2 - x1) : guide.band[1] - guide.band[0];
  const height = horizontal ? guide.band[1] - guide.band[0] : Math.abs(y2 - y1);
  return width > 0 && height > 0 ? { x, y, width, height } : undefined;
}

function drawSpacingCorridors(
  ctx: CanvasRenderingContext2D,
  guides: readonly CanvasSnapGuide[],
  guideColor: string,
) {
  let began = false;
  for (const guide of guides) {
    const rect = spacingCorridorRect(guide);
    if (!rect) continue;
    if (!began) {
      ctx.fillStyle = guideColor;
      ctx.globalAlpha = 0.075;
      began = true;
    }
    ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
  }
}

function drawAlignmentHairlines(
  ctx: CanvasRenderingContext2D,
  guides: readonly CanvasSnapGuide[],
  guideColor: string,
  zoom: number,
) {
  let hasLines = false;
  ctx.beginPath();
  for (const guide of guides) {
    if (guide.kind !== "alignment") continue;
    const [x1, y1, x2, y2] = guide.points;
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    hasLines = true;
  }
  if (!hasLines) return;
  ctx.strokeStyle = guideColor;
  ctx.lineWidth = 1 / zoom;
  ctx.globalAlpha = 0.9;
  ctx.stroke();
}

function strokeSpacingRulerLines(
  ctx: CanvasRenderingContext2D,
  guides: readonly CanvasSnapGuide[],
  guideColor: string,
  zoom: number,
): boolean {
  const tickHalf = TICK_HALF_PX / zoom;
  let hasSpacing = false;
  ctx.beginPath();
  for (const guide of guides) {
    if (guide.kind !== "spacing") continue;
    hasSpacing = true;
    const [x1, y1, x2, y2] = guide.points;
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    if (y1 === y2) {
      ctx.moveTo(x1, y1 - tickHalf);
      ctx.lineTo(x1, y1 + tickHalf);
      ctx.moveTo(x2, y2 - tickHalf);
      ctx.lineTo(x2, y2 + tickHalf);
    } else {
      ctx.moveTo(x1 - tickHalf, y1);
      ctx.lineTo(x1 + tickHalf, y1);
      ctx.moveTo(x2 - tickHalf, y2);
      ctx.lineTo(x2 + tickHalf, y2);
    }
  }
  if (!hasSpacing) return false;
  ctx.strokeStyle = guideColor;
  ctx.lineWidth = 1 / zoom;
  ctx.globalAlpha = 0.9;
  ctx.stroke();
  return true;
}

function resolveSpacingPill(guide: CanvasSnapGuide, zoom: number): { rect: RectBox; text: string } {
  const [x1, y1, x2, y2] = guide.points;
  const distance = Math.hypot(x2 - x1, y2 - y1);
  const text = String(Math.round(distance));
  const widthPx = Math.max(19, text.length * 6 + 9);
  const horizontal = y1 === y2;
  const fitsInside = distance * zoom >= (horizontal ? widthPx + 8 : PILL_HEIGHT_PX + 8);
  const offsetX = !fitsInside && !horizontal ? 6 : -widthPx / 2;
  const offsetY = !fitsInside && horizontal ? -(PILL_HEIGHT_PX + 5) : -PILL_HEIGHT_PX / 2;
  return {
    text,
    rect: {
      x: (x1 + x2) / 2 + offsetX / zoom,
      y: (y1 + y2) / 2 + offsetY / zoom,
      width: widthPx / zoom,
      height: PILL_HEIGHT_PX / zoom,
    },
  };
}

function drawSpacingRulers(input: {
  ctx: CanvasRenderingContext2D;
  guides: readonly CanvasSnapGuide[];
  guideColor: string;
  palette: CanvasPalette;
  zoom: number;
}) {
  const { ctx, guides, guideColor, palette, zoom } = input;
  if (!strokeSpacingRulerLines(ctx, guides, guideColor, zoom)) return;

  // Draw distance pills in a second pass so pills always sit cleanly on top of lines.
  const pillRadius = PILL_RADIUS_PX / zoom;
  ctx.globalAlpha = 1;
  ctx.font = `600 ${PILL_FONT_SIZE_PX / zoom}px ${palette.typography.fontFamily}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (const guide of guides) {
    if (guide.kind !== "spacing") continue;
    const { rect, text } = resolveSpacingPill(guide, zoom);
    ctx.fillStyle = guideColor;
    fillRoundedRect(ctx, rect, pillRadius);
    ctx.fillStyle = palette.canvas;
    ctx.fillText(text, rect.x + rect.width / 2, rect.y + rect.height / 2 + 0.35 / zoom);
  }
}

function drawAnchorCrosses(
  ctx: CanvasRenderingContext2D,
  anchors: readonly { x: number; y: number }[],
  guideColor: string,
  zoom: number,
) {
  const half = ANCHOR_HALF_PX / zoom;
  const seen = new Set<string>();
  let hasCrosses = false;
  ctx.beginPath();
  for (const { x, y } of anchors) {
    const key = `${Math.round(x * 2)},${Math.round(y * 2)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    ctx.moveTo(x - half, y - half);
    ctx.lineTo(x + half, y + half);
    ctx.moveTo(x - half, y + half);
    ctx.lineTo(x + half, y - half);
    hasCrosses = true;
  }
  if (!hasCrosses) return;
  ctx.strokeStyle = guideColor;
  ctx.lineWidth = 1.15 / zoom;
  ctx.lineCap = "round";
  ctx.globalAlpha = 0.94;
  ctx.stroke();
}

function fillRoundedRect(ctx: CanvasRenderingContext2D, rect: RectBox, radius: number) {
  const { x, y, width, height } = rect;
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
  ctx.fill();
}
