import type { InlineContext, Primitive, Rect, TextStyle } from "@markmap/core";

import type { MarkmapMediaKind, MarkmapRichResourceKind } from "./markmap-resources";

export interface MediaPillSpec {
  readonly kind: MarkmapMediaKind;
  readonly label: string;
}

const PILL_HEIGHT = 26;
const PILL_PADDING_X = 9;
const PILL_ICON_SIZE = 12;
const PILL_ICON_GAP = 6;
const PILL_MAX_LABEL_WIDTH = 186;
export const RESOURCE_ICON_SIZE = 11;
export const RESOURCE_ICON_GAP = 4;

function truncateTextToWidth(text: string, maxWidth: number, style: TextStyle, ctx: InlineContext): string {
  const clean = text.replace(/\s+/gu, " ").trim() || "Media";
  if (ctx.measurer.measure(clean, style.font) <= maxWidth) return clean;
  let end = clean.length;
  while (end > 1 && ctx.measurer.measure(`${clean.slice(0, end)}…`, style.font) > maxWidth) {
    end -= 1;
  }
  return `${clean.slice(0, Math.max(1, end))}…`;
}

function drawMediaPillIcon(kind: MarkmapMediaKind, x: number, y: number): Primitive[] {
  const fill = "var(--mm-note-dot)";
  if (kind === "video" || kind === "pending-video") {
    return [{ kind: "path", d: `M${x + 2},${y + 1.5}L${x + 10.5},${y + 6}L${x + 2},${y + 10.5}Z`, fill }];
  }
  if (kind === "audio") {
    return [
      { kind: "rect", x: x + 1, y: y + 4, w: 2, h: 4, r: 1, fill },
      { kind: "rect", x: x + 5, y: y + 1.5, w: 2, h: 9, r: 1, fill },
      { kind: "rect", x: x + 9, y: y + 3, w: 2, h: 6, r: 1, fill },
    ];
  }
  if (kind === "file") {
    return [
      {
        kind: "rect",
        x: x + 1.5,
        y: y + 1,
        w: 9,
        h: 10,
        r: 1.5,
        fill: "none",
        stroke: fill,
        strokeWidth: 1.2,
      },
      {
        kind: "path",
        d: `M${x + 4},${y + 5}H${x + 8}M${x + 4},${y + 7.5}H${x + 7.5}`,
        stroke: fill,
        strokeWidth: 1.1,
      },
    ];
  }
  return [
    {
      kind: "rect",
      x: x + 1,
      y: y + 2,
      w: 10,
      h: 8,
      r: 1.5,
      fill: "none",
      stroke: fill,
      strokeWidth: 1.2,
    },
    {
      kind: "path",
      d: `M${x + 2.5},${y + 8.5}L${x + 5.2},${y + 5.5}L${x + 7.5},${y + 7.5}L${x + 9.5},${y + 5.8}`,
      fill: "none",
      stroke: fill,
      strokeWidth: 1.1,
    },
  ];
}

export function measureMediaPill(label: string, style: TextStyle, ctx: InlineContext) {
  const pillFont = { ...style.font, size: Math.max(12, style.font.size - 1) };
  const pillStyle: TextStyle = { ...style, font: pillFont };
  const clipped = truncateTextToWidth(label, PILL_MAX_LABEL_WIDTH, pillStyle, ctx);
  const textWidth = ctx.measurer.measure(clipped, pillFont);
  const width = Math.ceil(PILL_PADDING_X * 2 + PILL_ICON_SIZE + PILL_ICON_GAP + textWidth);
  return {
    width,
    height: PILL_HEIGHT,
    baseline: Math.round((PILL_HEIGHT + pillFont.size * 0.72) / 2),
  };
}

export function renderMediaPill(
  spec: MediaPillSpec,
  box: Rect,
  style: TextStyle,
  ctx: InlineContext,
): Primitive[] {
  const pillFont = { ...style.font, size: Math.max(12, style.font.size - 1) };
  const pillStyle: TextStyle = { ...style, font: pillFont };
  const clipped = truncateTextToWidth(spec.label, PILL_MAX_LABEL_WIDTH, pillStyle, ctx);
  const textWidth = ctx.measurer.measure(clipped, pillFont);
  const iconX = box.x + PILL_PADDING_X;
  const iconY = box.y + (box.height - PILL_ICON_SIZE) / 2;
  const textX = iconX + PILL_ICON_SIZE + PILL_ICON_GAP;
  const baselineY = box.y + (box.height + pillFont.size * 0.72) / 2;

  return [
    {
      kind: "rect",
      x: box.x,
      y: box.y,
      w: box.width,
      h: box.height,
      r: 7,
      fill: "var(--mm-card-bg)",
      stroke: "var(--mm-edge)",
      strokeWidth: 1,
    },
    ...drawMediaPillIcon(spec.kind, iconX, iconY),
    {
      kind: "text",
      x: textX,
      y: 0,
      runs: [{ text: clipped, x: 0, y: baselineY, font: pillFont, fill: style.fill, width: textWidth }],
    },
  ];
}

export function renderGalleryCountBadge(box: Rect, count: number, style: TextStyle): Primitive[] {
  const text = `${count}`;
  const badgeFont = { ...style.font, size: 10, weight: 600, lineHeight: 14 };
  const badgeWidth = Math.max(20, text.length * 7 + 10);
  const badgeHeight = 16;
  const bx = box.x + box.width - badgeWidth - 6;
  const by = box.y + box.height - badgeHeight - 6;
  return [
    { kind: "rect", x: bx, y: by, w: badgeWidth, h: badgeHeight, r: 8, fill: "rgba(18, 19, 23, 0.78)" },
    {
      kind: "text",
      x: bx + badgeWidth / 2 - (text.length * 5.8) / 2,
      y: by + 11.5,
      runs: [{ text, x: 0, y: 0, font: badgeFont, fill: "#FFFFFF" }],
    },
  ];
}

export function drawResourceGlyph(kind: MarkmapRichResourceKind, x: number, y: number): Primitive[] {
  const stroke = "var(--mm-note-dot)";
  if (kind === "mermaid") {
    return [
      { kind: "rect", x: x + 0.5, y: y + 1, w: 4, h: 3.5, r: 0.8, fill: "none", stroke, strokeWidth: 1.1 },
      { kind: "rect", x: x + 6.5, y: y + 6.5, w: 4, h: 3.5, r: 0.8, fill: "none", stroke, strokeWidth: 1.1 },
      {
        kind: "path",
        d: `M${x + 2.5},${y + 4.5}V${y + 8.2}H${x + 6.5}`,
        fill: "none",
        stroke,
        strokeWidth: 1.1,
      },
    ];
  }
  if (kind === "table") {
    return [
      { kind: "rect", x: x + 0.5, y: y + 1, w: 10, h: 9, r: 1.4, fill: "none", stroke, strokeWidth: 1.1 },
      {
        kind: "path",
        d: `M${x + 0.5},${y + 4.5}H${x + 10.5}M${x + 5.5},${y + 1}V${y + 10}`,
        fill: "none",
        stroke,
        strokeWidth: 1,
      },
    ];
  }
  if (kind === "code") {
    return [
      {
        kind: "path",
        d: `M${x + 3.8},${y + 2.5}L${x + 1},${y + 5.5}L${x + 3.8},${y + 8.5}M${x + 7.2},${y + 2.5}L${x + 10},${y + 5.5}L${x + 7.2},${y + 8.5}`,
        fill: "none",
        stroke,
        strokeWidth: 1.2,
      },
    ];
  }
  if (kind === "math") {
    return [
      {
        kind: "path",
        d: `M${x + 9},${y + 1.5}H${x + 2}L${x + 6},${y + 5.5}L${x + 2},${y + 9.5}H${x + 9}`,
        fill: "none",
        stroke,
        strokeWidth: 1.2,
      },
    ];
  }
  if (kind === "callout") {
    return [
      { kind: "rect", x: x + 1, y: y + 1.5, w: 9, h: 8, r: 1.8, fill: "none", stroke, strokeWidth: 1.1 },
      {
        kind: "path",
        d: `M${x + 5.5},${y + 3.8}V${y + 6.2}M${x + 5.5},${y + 7.5}V${y + 7.8}`,
        fill: "none",
        stroke,
        strokeWidth: 1.2,
      },
    ];
  }
  if (kind === "toggle") {
    return [{ kind: "path", d: `M${x + 3},${y + 2}L${x + 8.5},${y + 5.5}L${x + 3},${y + 9}Z`, fill: stroke }];
  }
  const dot = 5;
  return [{ kind: "rect", x: x + 2.5, y: y + 3, w: dot, h: dot, r: dot / 2, fill: stroke }];
}
