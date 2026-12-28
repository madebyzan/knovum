import type { VisualCardTemplate } from "./card-templates";

export interface CanvasRect {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
}

export const CARD_SANS_FONT =
  '"PingFang SC", -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif';
export const CARD_SERIF_FONT =
  '"Songti SC", "STSong", "Noto Serif SC", "Source Han Serif SC", Georgia, serif';
export const CARD_MONO_FONT = '"SF Mono", ui-monospace, Menlo, monospace';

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

export function wrapCanvasLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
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

export function drawRoundedRect(ctx: CanvasRenderingContext2D, { x, y, w, h, r }: CanvasRect): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawGraphLines(ctx: CanvasRenderingContext2D, width: number, height: number, color: string): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  const step = 44;
  ctx.beginPath();
  for (let x = step; x < width; x += step) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, height);
  }
  for (let y = step; y < height; y += step) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(width, y + 0.5);
  }
  ctx.stroke();
  ctx.restore();
}

function drawCornerTicks(
  ctx: CanvasRenderingContext2D,
  box: { m: number; width: number; height: number; color: string },
): void {
  const { m, width, height, color } = box;
  const len = 18;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  const corners: Array<[number, number, number, number]> = [
    [m, m, 1, 1],
    [width - m, m, -1, 1],
    [m, height - m, 1, -1],
    [width - m, height - m, -1, -1],
  ];
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + dy * len);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + dx * len, cy);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawArtDirectedCanvas(
  ctx: CanvasRenderingContext2D,
  tpl: VisualCardTemplate,
  opts: { width: number; height: number; isCover: boolean; index: number },
): void {
  const { width, height, isCover, index } = opts;
  const grad = ctx.createLinearGradient(0, 0, width * 0.35, height);
  grad.addColorStop(0, tpl.bgTop);
  grad.addColorStop(1, tpl.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  if (tpl.id === "minimal-paper") {
    const m = Math.round(width * 0.052);
    ctx.strokeStyle = tpl.borderColor;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(m, m, width - m * 2, height - m * 2);
    drawCornerTicks(ctx, { m: m - 10, width, height, color: tpl.mutedColor });
    return;
  }

  if (tpl.id === "editorial-bold") {
    if (isCover) {
      const bandH = Math.round(height * 0.24);
      ctx.fillStyle = tpl.accentColor;
      ctx.fillRect(0, 0, width, bandH);
    } else {
      ctx.fillStyle = tpl.accentColor;
      ctx.fillRect(0, 0, width, 20);
      ctx.save();
      ctx.font = `700 ${Math.round(width * 0.24)}px ${CARD_SERIF_FONT}`;
      ctx.fillStyle = "rgba(18, 18, 18, 0.045)";
      const wm = String(index + 1).padStart(2, "0");
      ctx.fillText(wm, width - ctx.measureText(wm).width - 64, Math.round(height * 0.28));
      ctx.restore();
    }
    return;
  }

  if (tpl.id === "knowledge-grid") {
    drawGraphLines(ctx, width, height, "rgba(21, 111, 91, 0.075)");
    ctx.fillStyle = tpl.accentColor;
    ctx.fillRect(0, 0, width, 12);
    return;
  }

  // dark-slate: obsidian atmosphere + indigo radial aura + fine architectural grid
  const aura = ctx.createRadialGradient(
    width * 0.85,
    height * 0.14,
    16,
    width * 0.85,
    height * 0.14,
    width * 0.68,
  );
  aura.addColorStop(0, "rgba(99, 102, 241, 0.22)");
  aura.addColorStop(0.55, "rgba(139, 92, 246, 0.08)");
  aura.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, width, height);
  drawGraphLines(ctx, width, height, "rgba(255, 255, 255, 0.032)");

  const topRule = ctx.createLinearGradient(0, 0, width, 0);
  topRule.addColorStop(0, "#6366F1");
  topRule.addColorStop(0.55, "#A78BFA");
  topRule.addColorStop(1, "rgba(167, 139, 250, 0)");
  ctx.fillStyle = topRule;
  ctx.fillRect(0, 0, width, 6);
}

export function drawMastheadAndFooter(
  ctx: CanvasRenderingContext2D,
  tpl: VisualCardTemplate,
  m: { width: number; height: number; padX: number; innerW: number; isBoldCover: boolean; isSerif: boolean },
  meta: { badge: string; page: string; footer: string; showSwipe: boolean },
): void {
  const headerY = m.isBoldCover ? Math.round(m.height * 0.12) : 122;
  ctx.font = `600 22px ${CARD_MONO_FONT}`;
  ctx.fillStyle = m.isBoldCover ? "#FFFFFF" : tpl.accentColor;
  ctx.fillText(meta.badge, m.padX, headerY);

  ctx.fillStyle = m.isBoldCover ? "rgba(255,255,255,0.92)" : tpl.mutedColor;
  ctx.fillText(meta.page, m.padX + m.innerW - ctx.measureText(meta.page).width, headerY);

  if (!m.isBoldCover) {
    ctx.strokeStyle = tpl.borderColor;
    ctx.lineWidth = tpl.id === "editorial-bold" ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.moveTo(m.padX, headerY + 26);
    ctx.lineTo(m.padX + m.innerW, headerY + 26);
    ctx.stroke();
  }

  const footerY = m.height - 96;
  ctx.strokeStyle = tpl.borderColor;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(m.padX, footerY - 40);
  ctx.lineTo(m.padX + m.innerW, footerY - 40);
  ctx.stroke();

  ctx.font = `500 23px ${m.isSerif ? CARD_SERIF_FONT : CARD_SANS_FONT}`;
  ctx.fillStyle = tpl.mutedColor;
  ctx.fillText(meta.footer.slice(0, 40), m.padX, footerY);

  if (meta.showSwipe) {
    const cue = "SWIPE →";
    ctx.font = `600 21px ${CARD_MONO_FONT}`;
    ctx.fillStyle = tpl.accentColor;
    ctx.fillText(cue, m.padX + m.innerW - ctx.measureText(cue).width, footerY);
  }
}
