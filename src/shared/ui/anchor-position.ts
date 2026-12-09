import { clamp } from "es-toolkit";
import type { CSSProperties } from "vue";

const VIEWPORT_MARGIN = 12;
const ANCHOR_GAP = 6;

export interface AnchorPositionOptions {
  readonly width: number;
  readonly topFlipThreshold: number;
}

/**
 * Computes fixed-viewport placement above (or flipped below) an inline anchor rect, clamped inside
 * the window bounds. Shared by citation previews and WikiLink popovers.
 */
export function positionAnchorRect(
  rect: DOMRect,
  options: AnchorPositionOptions,
): { placement: "top" | "bottom"; style: CSSProperties } {
  const viewportWidth = globalThis.innerWidth || 1280;
  const viewportHeight = globalThis.innerHeight || 800;
  const centerX = rect.left + rect.width / 2;
  const left = clamp(
    centerX - options.width / 2,
    VIEWPORT_MARGIN,
    Math.max(VIEWPORT_MARGIN, viewportWidth - options.width - VIEWPORT_MARGIN),
  );
  if (rect.top < options.topFlipThreshold) {
    return {
      placement: "bottom",
      style: { left: `${Math.round(left)}px`, top: `${Math.round(rect.bottom + ANCHOR_GAP)}px` },
    };
  }
  return {
    placement: "top",
    style: {
      left: `${Math.round(left)}px`,
      bottom: `${Math.round(viewportHeight - rect.top + ANCHOR_GAP)}px`,
    },
  };
}
