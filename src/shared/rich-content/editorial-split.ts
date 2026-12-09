import { clamp } from "es-toolkit";

import { formatDirectiveAttrs } from "./markdown-directives";

export type EditorialSplitSide = "left" | "right";
export type EditorialSplitAlign = "top" | "center";

export const DEFAULT_SPLIT_RATIO = 46;
export const MIN_SPLIT_RATIO = 30;
export const MAX_SPLIT_RATIO = 65;

export function normalizeSplitSide(value: unknown): EditorialSplitSide {
  return typeof value === "string" && value.trim().toLowerCase() === "right" ? "right" : "left";
}

export function normalizeSplitAlign(value: unknown): EditorialSplitAlign {
  return typeof value === "string" && value.trim().toLowerCase() === "center" ? "center" : "top";
}

export function normalizeSplitRatio(value: unknown): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return DEFAULT_SPLIT_RATIO;
  return clamp(Math.round(num), MIN_SPLIT_RATIO, MAX_SPLIT_RATIO);
}

export function formatSplitDirectiveHeader(
  side: EditorialSplitSide,
  ratio: number,
  align: EditorialSplitAlign,
): string {
  const cleanRatio = normalizeSplitRatio(ratio);
  const attrs = formatDirectiveAttrs({
    side,
    ratio: cleanRatio === DEFAULT_SPLIT_RATIO ? undefined : cleanRatio,
    align: align === "top" ? undefined : align,
  });
  return `:::split${attrs}`;
}
