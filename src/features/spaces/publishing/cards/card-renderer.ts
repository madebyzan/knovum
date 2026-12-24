import type { ParsedCardSlideDraft } from "../formatting/thread-splitter";
import {
  getVisualCardTemplate,
  VISUAL_CARD_DIMENSIONS,
  type VisualCardAspectId,
  type VisualCardTemplate,
  type VisualCardTemplateId,
} from "./card-templates";

export interface RenderedVisualCard {
  slideId: string;
  fileName: string;
  width: number;
  height: number;
  dataUrl: string;
  base64: string;
}

interface RoundedRectGeometry {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
}

const CARD_FONT = '"PingFang SC", -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif';

function wrapCanvasLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let current = "";
  for (const ch of text) {
    if (ch === "\n") {
      lines.push(current);
      current = "";
      continue;
    }
    const candidate = current + ch;
    if (ctx.measureText(candidate).width > maxWidth && current.length > 0) {
      lines.push(current);
      current = ch.trimStart();
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawRoundedRect(ctx: CanvasRenderingContext2D, rect: RoundedRectGeometry): void {
  const { x, y, w, h, r } = rect;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawEditorialBackdrop(
  ctx: CanvasRenderingContext2D,
  tpl: VisualCardTemplate,
  size: { width: number; height: number; pad: number },
): void {
  const { width, height, pad } = size;
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, tpl.bgTop);
  grad.addColorStop(1, tpl.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  const halo = ctx.createRadialGradient(
    width * 0.85,
    height * 0.12,
    20,
    width * 0.85,
    height * 0.12,
    width * 0.55,
  );
  halo.addColorStop(0, tpl.accentSoft);
  halo.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, width, height);

  if (tpl.showGrid) {
    ctx.strokeStyle = tpl.borderColor;
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 1;
    for (let x = 0; x < width; x += 54) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y < height; y += 54) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  const sheet: RoundedRectGeometry = { x: pad, y: pad, w: width - pad * 2, h: height - pad * 2, r: 36 };
  ctx.save();
  ctx.shadowColor = "rgba(15, 23, 42, 0.08)";
  ctx.shadowBlur = 42;
  ctx.shadowOffsetY = 18;
  drawRoundedRect(ctx, sheet);
  ctx.fillStyle = tpl.cardBg;
  ctx.fill();
  ctx.restore();

  drawRoundedRect(ctx, sheet);
  ctx.lineWidth = 2;
  ctx.strokeStyle = tpl.borderColor;
  ctx.stroke();
}

function drawBulletList(
  ctx: CanvasRenderingContext2D,
  tpl: VisualCardTemplate,
  layout: {
    bullets: readonly string[];
    innerX: number;
    innerW: number;
    startY: number;
    maxY: number;
    bodySize: number;
  },
): void {
  let cursorY = layout.startY;
  const cleanBullets = layout.bullets.map((b) => b.trim()).filter(Boolean);
  for (const [idx, bullet] of cleanBullets.entries()) {
    if (cursorY > layout.maxY) break;
    const badgeSize = 40;
    drawRoundedRect(ctx, { x: layout.innerX, y: cursorY - 30, w: badgeSize, h: badgeSize, r: 12 });
    ctx.fillStyle = tpl.accentSoft;
    ctx.fill();
    ctx.font = `700 22px ${CARD_FONT}`;
    ctx.fillStyle = tpl.accentColor;
    const numText = String(idx + 1).padStart(2, "0");
    ctx.fillText(numText, layout.innerX + (badgeSize - ctx.measureText(numText).width) / 2, cursorY - 2);

    ctx.font = `400 ${layout.bodySize}px ${CARD_FONT}`;
    ctx.fillStyle = tpl.bodyColor;
    for (const line of wrapCanvasLines(ctx, bullet, layout.innerW - 60)) {
      if (cursorY > layout.maxY) break;
      ctx.fillText(line, layout.innerX + 60, cursorY);
      cursorY += Math.round(layout.bodySize * 1.56);
    }
    cursorY += 28;
  }
}

function drawHeaderAndFooter(
  ctx: CanvasRenderingContext2D,
  tpl: VisualCardTemplate,
  meta: {
    badgeLabel: string;
    pageLabel: string;
    footerText: string;
    innerX: number;
    innerW: number;
    pad: number;
    cardH: number;
  },
): void {
  const headerY = meta.pad + 86;
  ctx.font = `600 24px ${CARD_FONT}`;
  const badgeW = ctx.measureText(meta.badgeLabel).width + 40;
  drawRoundedRect(ctx, { x: meta.innerX, y: headerY - 30, w: badgeW, h: 46, r: 23 });
  ctx.fillStyle = tpl.accentSoft;
  ctx.fill();
  ctx.fillStyle = tpl.accentColor;
  ctx.fillText(meta.badgeLabel, meta.innerX + 20, headerY + 2);

  ctx.fillStyle = tpl.mutedColor;
  const pageW = ctx.measureText(meta.pageLabel).width;
  ctx.fillText(meta.pageLabel, meta.innerX + meta.innerW - pageW, headerY + 2);

  const footerY = meta.pad + meta.cardH - 58;
  ctx.strokeStyle = tpl.borderColor;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(meta.innerX, footerY - 40);
  ctx.lineTo(meta.innerX + meta.innerW, footerY - 40);
  ctx.stroke();

  ctx.font = `500 24px ${CARD_FONT}`;
  ctx.fillStyle = tpl.mutedColor;
  ctx.fillText(meta.footerText.slice(0, 52), meta.innerX, footerY);
}

export function renderCardSlideToPng(options: {
  slide: ParsedCardSlideDraft;
  index: number;
  total: number;
  templateId: VisualCardTemplateId;
  aspect: VisualCardAspectId;
  badgeText?: string;
}): RenderedVisualCard | null {
  if (typeof document === "undefined") return null;
  const { width, height } = VISUAL_CARD_DIMENSIONS[options.aspect];
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const tpl = getVisualCardTemplate(options.templateId);
  const pad = Math.round(width * 0.06);
  const cardW = width - pad * 2;
  const cardH = height - pad * 2;
  const innerX = pad + 72;
  const innerW = cardW - 144;

  drawEditorialBackdrop(ctx, tpl, { width, height, pad });
  drawHeaderAndFooter(ctx, tpl, {
    badgeLabel: options.badgeText || (options.index === 0 ? "KNOVUM NOTE" : `KEY POINT ${options.index}`),
    pageLabel: `${String(options.index + 1).padStart(2, "0")} / ${String(options.total).padStart(2, "0")}`,
    footerText: options.slide.footer.trim() || "Curated with Knovum",
    innerX,
    innerW,
    pad,
    cardH,
  });

  const isCover = options.index === 0;
  const titleSize = isCover ? 68 : 54;
  let cursorY = pad + (isCover ? 210 : 185);
  ctx.font = `700 ${titleSize}px ${CARD_FONT}`;
  ctx.fillStyle = tpl.titleColor;
  for (const line of wrapCanvasLines(ctx, options.slide.heading, innerW).slice(0, 4)) {
    ctx.fillText(line, innerX, cursorY);
    cursorY += Math.round(titleSize * 1.32);
  }
  cursorY += 16;
  drawRoundedRect(ctx, { x: innerX, y: cursorY, w: 84, h: 8, r: 4 });
  ctx.fillStyle = tpl.accentColor;
  ctx.fill();

  drawBulletList(ctx, tpl, {
    bullets: options.slide.bullets,
    innerX,
    innerW,
    startY: cursorY + 72,
    maxY: pad + cardH - 135,
    bodySize: isCover ? 34 : 36,
  });

  const dataUrl = canvas.toDataURL("image/png");
  return {
    slideId: options.slide.id,
    fileName: `knovum-card-${String(options.index + 1).padStart(2, "0")}.png`,
    width,
    height,
    dataUrl,
    base64: dataUrl.replace(/^data:image\/png;base64,/u, ""),
  };
}
