/**
 * World-space camera scale representing comfortable 100% spatial working density on desktop.
 *
 * Cards keep their full-resolution internal DOM layout so typography and chrome stay sharp and
 * uncramped, while 100% displays roughly 1.9× more canvas area per viewport (~12–16 cards on a
 * standard laptop screen) for a true spatial workbench feel.
 */
export const CANVAS_REFERENCE_ZOOM = 0.72;
export const CANVAS_MIN_ZOOM = 0.08;
export const CANVAS_MAX_ZOOM = 3;
export const CANVAS_FIT_MAX_ZOOM = CANVAS_REFERENCE_ZOOM * 1.5;
/** Display zoom percentage below which cards switch from mounted DOM content to Konva overview. */
const CANVAS_OVERVIEW_ZOOM_PERCENT = 50;

/** Converts internal camera world scale to the user-facing zoom percentage (100% = reference). */
export function canvasDisplayZoomPercent(worldZoom: number): number {
  return Math.round((worldZoom / CANVAS_REFERENCE_ZOOM) * 100);
}

/** Converts a user-facing zoom percentage (e.g. 100) to internal camera world scale. */
export function canvasWorldZoomFromPercent(percent: number): number {
  return (percent / 100) * CANVAS_REFERENCE_ZOOM;
}

/** World-space zoom threshold where mounted DOM node content and resting relation pills become legible. */
export const CANVAS_CONTENT_MIN_ZOOM = canvasWorldZoomFromPercent(CANVAS_OVERVIEW_ZOOM_PERCENT);
