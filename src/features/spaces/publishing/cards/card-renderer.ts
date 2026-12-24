import type { ParsedCardSlideDraft } from "../formatting/thread-splitter";
import {
  getVisualCardTemplate,
  VISUAL_CARD_DIMENSIONS,
  type VisualCardAspectId,
  type VisualCardTemplate,
  type VisualCardTemplateId,
} from "./card-templates";

export interface RenderedCardSlide {
  slideId: string;
  fileName: string;
  width: number;
  height: number;
  dataUrl: string;
  base64: string;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
}

const CARD_FONT = '"PingFang SC", -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif';
const CJK_RE = /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/u;

function rebalanceOrphanCjkLine(lines: string[]): string[] {
  if (lines.length < 2) return lines;
  const last = lines[lines.length - 1] ?? "";
  const prev = lines[lines.length - 2] ?? "";
  if (last.length === 0 || last.length > 2 || last.includes(" ") || !CJK_RE.test(last) || prev.length < 6) {
    return lines;
  }
  const shift = Math.min(2, prev.length - 4);
  if (shift <= 0) return lines;
  const next = [...lines];
  next[next.length - 2] = prev.slice(0, prev.length - shift);
  next[next.length - 1] = prev.slice(prev.length - shift) + last;
  return next;
}

function wrapCanvasLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const result: string[] = [];
  for (const paragraph of text.split("\n")) {
    const paraLines: string[] = [];
    let current = "";
    for (const ch of paragraph) {
      const candidate = current + ch;
      if (ctx.measureText(candidate).width > maxWidth && current.length > 0) {
        paraLines.push(current);
        current = ch.trimStart();
      } else {
        current = candidate;
      }
    }
    if (current) paraLines.push(current);
    result.push(...rebalanceOrphanCjkLine(paraLines));
  }
  return result;
}

function drawRoundedRect(ctx: CanvasRenderingContext2D, { x, y, w, h, r }: Rect): void {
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

  const halo = ctx.createRadialGradient(width * 0.86, height * 0.1, 18, width * 0.86, height * 0.1, width * 0.56);
  halo.addColorStop(0, tpl.accentSoft);
  halo.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, width, height);

  if (tpl.showGrid) {
    ctx.fillStyle = tpl.borderColor;
    ctx.globalAlpha = 0.36;
    for (let x = 28; x < width; x += 42) {
      for (let y = 28; y < height; y += 42) {
        ctx.beginPath();
        ctx.arc(x, y, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  const sheet: Rect = { x: pad, y: pad, w: width - pad * 2, h: height - pad * 2, r: 36 };
  ctx.save();
  ctx.shadowColor = "rgba(15, 23, 42, 0.08)";
  ctx.shadowBlur = 44;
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
  layout: { bullets: readonly string[]; innerX: number; innerW: number; startY: number; maxY: number; bodySize: number },
): void {
  let cursorY = layout.startY;
  const cleanBullets = layout.bullets.map((b) => b.trim()).filter(Boolean);
  for (const [idx, bullet] of cleanBullets.entries()) {
    if (cursorY > layout.maxY) break;
    drawRoundedRect(ctx, { x: layout.innerX, y: cursorY - 31, w: 42, h: 42, r: 12 });
    ctx.fillStyle = tpl.accentSoft;
    ctx.fill();
    ctx.font = `700 21px ${CARD_FONT}`;
    ctx.fillStyle = tpl.accentColor;
    const numText = String(idx + 1).padStart(2, "0");
    ctx.fillText(numText, layout.innerX + (42 - ctx.measureText(numText).width) / 2, cursorY - 2);

    ctx.font = `400 ${layout.bodySize}px ${CARD_FONT}`;
    ctx.fillStyle = tpl.bodyColor;
    for (const line of wrapCanvasLines(ctx, bullet, layout.innerW - 64)) {
      if (cursorY > layout.maxY) break;
      ctx.fillText(line, layout.innerX + 64, cursorY);
      cursorY += Math.round(layout.bodySize * 1.58);
    }
    cursorY += 28;
  }
}

function drawSlideChrome(
  ctx: CanvasRenderingContext2D,
  tpl: VisualCardTemplate,
  meta: {
    badgeLabel: string;
    pageLabel: string;
    footerText: string;
    showSwipeCue: boolean;
    innerX: number;
    innerW: number;
    pad: number;
    cardH: number;
  },
): void {
  const headerY = meta.pad + 88;
  ctx.font = `600 22px ${CARD_FONT}`;
  const badgeW = ctx.measureText(meta.badgeLabel).width + 38;
  drawRoundedRect(ctx, { x: meta.innerX, y: headerY - 29, w: badgeW, h: 44, r: 22 });
  ctx.fillStyle = tpl.accentSoft;
  ctx.fill();
  ctx.fillStyle = tpl.accentColor;
  ctx.fillText(meta.badgeLabel, meta.innerX + 19, headerY + 1);

  ctx.fillStyle = tpl.mutedColor;
  ctx.fillText(meta.pageLabel, meta.innerX + meta.innerW - ctx.measureText(meta.pageLabel).width, headerY + 1);

  const footerY = meta.pad + meta.cardH - 58;
  ctx.strokeStyle = tpl.borderColor;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(meta.innerX, footerY - 42);
  ctx.lineTo(meta.innerX + meta.innerW, footerY - 42);
  ctx.stroke();

  ctx.font = `500 23px ${CARD_FONT}`;
  ctx.fillStyle = tpl.mutedColor;
  ctx.fillText(meta.footerText.slice(0, 44), meta.innerX, footerY);

  if (meta.showSwipeCue) {
    const cue = "Swipe →";
    ctx.fillStyle = tpl.accentColor;
    ctx.fillText(cue, meta.innerX + meta.innerW - ctx.measureText(cue).width, footerY);
  }
}

export function renderCardSlideToPng(options: {
  slide: ParsedCardSlideDraft;
  index: number;
  total: number;
  templateId: VisualCardTemplateId;
  aspect: VisualCardAspectId;
  badgeText?: string;
}): RenderedCardSlide | null {
  if (typeof document === "undefined") return null;
  const { width, height } = VISUAL_CARD_DIMENSIONS[options.aspect];
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const tpl = getVisualCardTemplate(options.templateId);
  const pad = Math.round(width * 0.056);
  const cardW = width - pad * 2;
  const cardH = height - pad * 2;
  const innerX = pad + 72;
  const innerW = cardW - 144;

  drawEditorialBackdrop(ctx, tpl, { width, height, pad });
  drawSlideChrome(ctx, tpl, {
    badgeLabel: options.badgeText || (options.index === 0 ? "KNOVUM NOTE" : `KEY POINT ${options.index}`),
    pageLabel: `${String(options.index + 1).padStart(2, "0")} / ${String(options.total).padStart(2, "0")}`,
    footerText: options.slide.footer.trim() || "Curated with Knovum",
    showSwipeCue: options.total > 1 && options.index < options.total - 1,
    innerX,
    innerW,
    pad,
    cardH,
  });

  const isCover = options.index === 0;
  const titleSize = isCover ? 66 : 54;
  let cursorY = pad + (isCover ? 216 : 188);
  ctx.font = `700 ${titleSize}px ${CARD_FONT}`;
  ctx.fillStyle = tpl.titleColor;
  for (const line of wrapCanvasLines(ctx, options.slide.heading, innerW).slice(0, 4)) {
    ctx.fillText(line, innerX, cursorY);
    cursorY += Math.round(titleSize * 1.34);
  }
  cursorY += 18;
  drawRoundedRect(ctx, { x: innerX, y: cursorY, w: 72, h: 7, r: 4 });
  ctx.fillStyle = tpl.accentColor;
  ctx.fill();

  drawBulletList(ctx, tpl, {
    bullets: options.slide.bullets,
    innerX,
    innerW,
    startY: cursorY + 72,
    maxY: pad + cardH - 138,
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
