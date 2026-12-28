import type { ParsedCardSlideDraft } from "../formatting/thread-splitter";
import {
  CARD_MONO_FONT,
  CARD_SANS_FONT,
  CARD_SERIF_FONT,
  drawArtDirectedCanvas,
  drawMastheadAndFooter,
  drawRoundedRect,
  wrapCanvasLines,
} from "./card-canvas-draw";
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

interface LayoutMetrics {
  readonly width: number;
  readonly height: number;
  readonly padX: number;
  readonly innerW: number;
  readonly isCover: boolean;
  readonly isBoldCover: boolean;
  readonly isSerif: boolean;
}

function drawBoxedBullet(
  ctx: CanvasRenderingContext2D,
  tpl: VisualCardTemplate,
  m: LayoutMetrics,
  item: { num: string; lines: readonly string[]; y: number; bodySize: number; lineH: number },
): number {
  const blockH = item.lines.length * item.lineH + 44;
  drawRoundedRect(ctx, { x: m.padX, y: item.y, w: m.innerW, h: blockH, r: 18 });
  ctx.fillStyle = tpl.cardBg;
  ctx.fill();
  ctx.strokeStyle = tpl.borderColor;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  drawRoundedRect(ctx, { x: m.padX, y: item.y + 18, w: 5, h: blockH - 36, r: 3 });
  ctx.fillStyle = tpl.accentColor;
  ctx.fill();

  ctx.font = `700 22px ${CARD_MONO_FONT}`;
  ctx.fillStyle = tpl.accentColor;
  ctx.fillText(item.num, m.padX + 28, item.y + 48);

  ctx.font = `400 ${item.bodySize}px ${CARD_SANS_FONT}`;
  ctx.fillStyle = tpl.bodyColor;
  let lineY = item.y + 48;
  for (const line of item.lines) {
    ctx.fillText(line, m.padX + 78, lineY);
    lineY += item.lineH;
  }
  return blockH + 22;
}

function drawEditorialBullet(
  ctx: CanvasRenderingContext2D,
  tpl: VisualCardTemplate,
  m: LayoutMetrics,
  item: { idx: number; num: string; lines: readonly string[]; y: number; bodySize: number; lineH: number },
): number {
  if (item.idx > 0) {
    ctx.strokeStyle = tpl.borderColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(m.padX, item.y - 16);
    ctx.lineTo(m.padX + m.innerW, item.y - 16);
    ctx.stroke();
  }
  ctx.font = `600 24px ${CARD_MONO_FONT}`;
  ctx.fillStyle = tpl.accentColor;
  ctx.fillText(item.num, m.padX, item.y + Math.round(item.bodySize * 0.92));

  ctx.font = `400 ${item.bodySize}px ${CARD_SANS_FONT}`;
  ctx.fillStyle = tpl.bodyColor;
  let lineY = item.y + Math.round(item.bodySize * 0.95);
  for (const line of item.lines) {
    ctx.fillText(line, m.padX + 64, lineY);
    lineY += item.lineH;
  }
  return item.lines.length * item.lineH + 40;
}

function drawBulletModules(
  ctx: CanvasRenderingContext2D,
  tpl: VisualCardTemplate,
  m: LayoutMetrics,
  opts: { bullets: readonly string[]; startY: number; maxY: number; bodySize: number; boxed: boolean },
): void {
  let y = opts.startY;
  const lineH = Math.round(opts.bodySize * 1.62);
  const textW = opts.boxed ? m.innerW - 104 : m.innerW - 72;
  for (const [idx, bullet] of opts.bullets.entries()) {
    ctx.font = `400 ${opts.bodySize}px ${CARD_SANS_FONT}`;
    const lines = wrapCanvasLines(ctx, bullet, textW).slice(0, 4);
    const estH = lines.length * lineH + (opts.boxed ? 44 : 24);
    if (y + estH > opts.maxY) break;
    const num = String(idx + 1).padStart(2, "0");
    y += opts.boxed
      ? drawBoxedBullet(ctx, tpl, m, { num, lines, y, bodySize: opts.bodySize, lineH })
      : drawEditorialBullet(ctx, tpl, m, { idx, num, lines, y, bodySize: opts.bodySize, lineH });
  }
}

function computeCenteredStartY(
  ctx: CanvasRenderingContext2D,
  m: LayoutMetrics,
  opts: {
    titleLines: readonly string[];
    titleSize: number;
    bullets: readonly string[];
    bodySize: number;
    boxed: boolean;
  },
): number {
  const safeTop = m.isBoldCover ? Math.round(m.height * 0.31) : 210;
  const safeBottom = m.height - 165;
  ctx.font = `400 ${opts.bodySize}px ${CARD_SANS_FONT}`;
  const textW = opts.boxed ? m.innerW - 104 : m.innerW - 72;
  let totalH = opts.titleLines.length * Math.round(opts.titleSize * 1.32) + 56;
  for (const b of opts.bullets) {
    const count = wrapCanvasLines(ctx, b, textW).slice(0, 4).length;
    totalH += count * Math.round(opts.bodySize * 1.62) + (opts.boxed ? 64 : 44);
  }
  const extra = Math.max(0, safeBottom - safeTop - totalH);
  return safeTop + Math.round(extra * 0.28) + Math.round(opts.titleSize * 0.85);
}

function resolveSlideTypography(tpl: VisualCardTemplate, m: LayoutMetrics, bullets: readonly string[]) {
  const isDense = bullets.join("").length > 140 || bullets.length >= 4;
  const titleSize = m.isCover ? (isDense ? 76 : 90) : 64;
  const bodySize = isDense ? 34 : 38;
  const boxed = tpl.id === "knowledge-grid" || tpl.id === "dark-slate";
  const titleFont = `${m.isSerif ? "700" : "800"} ${titleSize}px ${m.isSerif ? CARD_SERIF_FONT : CARD_SANS_FONT}`;
  const ruleW = tpl.id === "editorial-bold" ? 112 : 68;
  const ruleH = m.isSerif ? 4 : 7;
  return { titleSize, bodySize, boxed, titleFont, ruleW, ruleH };
}

function resolveSlideBadge(options: { badgeText?: string; index: number }): string {
  if (options.badgeText) return options.badgeText;
  return options.index === 0 ? "EDITORIAL · NOTE" : `CHAPTER · ${String(options.index).padStart(2, "0")}`;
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
  const padX = Math.round(width * 0.095);
  const isCover = options.index === 0;
  const m: LayoutMetrics = {
    width,
    height,
    padX,
    innerW: width - padX * 2,
    isCover,
    isBoldCover: isCover && tpl.id === "editorial-bold",
    isSerif: tpl.id === "minimal-paper",
  };

  drawArtDirectedCanvas(ctx, tpl, { width, height, isCover, index: options.index });
  drawMastheadAndFooter(ctx, tpl, m, {
    badge: resolveSlideBadge(options),
    page: `${String(options.index + 1).padStart(2, "0")} / ${String(options.total).padStart(2, "0")}`,
    footer: options.slide.footer.trim() || "Knovum",
    showSwipe: options.total > 1 && options.index < options.total - 1,
  });

  const cleanBullets = options.slide.bullets
    .map((b) => b.trim())
    .filter(Boolean)
    .slice(0, 5);
  const plan = resolveSlideTypography(tpl, m, cleanBullets);
  ctx.font = plan.titleFont;
  const titleLines = wrapCanvasLines(ctx, options.slide.heading || "Untitled", m.innerW).slice(0, 4);
  let cursorY = computeCenteredStartY(ctx, m, {
    titleLines,
    titleSize: plan.titleSize,
    bullets: cleanBullets,
    bodySize: plan.bodySize,
    boxed: plan.boxed,
  });

  ctx.font = plan.titleFont;
  ctx.fillStyle = tpl.titleColor;
  for (const line of titleLines) {
    ctx.fillText(line, m.padX, cursorY);
    cursorY += Math.round(plan.titleSize * 1.32);
  }
  ctx.fillStyle = tpl.accentColor;
  ctx.fillRect(m.padX, cursorY - 12, plan.ruleW, plan.ruleH);

  drawBulletModules(ctx, tpl, m, {
    bullets: cleanBullets,
    startY: cursorY + 42,
    maxY: height - 165,
    bodySize: plan.bodySize,
    boxed: plan.boxed,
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
