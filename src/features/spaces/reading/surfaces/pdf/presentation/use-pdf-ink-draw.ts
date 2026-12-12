import { clamp } from "es-toolkit";
import { onBeforeUnmount, toValue, watch, type MaybeRefOrGetter } from "vue";

import type { InkPoint } from "../../../../../../shared/contracts/generated/spaces/InkPoint";
import type { InkStroke } from "../../../../../../shared/contracts/generated/spaces/InkStroke";

const SVG_NS = "http://www.w3.org/2000/svg";
const MIN_POINT_DELTA = 0.0025;
const MAX_STROKE_POINTS = 500;

interface ActiveInkDraw {
  pageNumber: number;
  pageElement: HTMLElement;
  svg: SVGSVGElement;
  polyline: SVGPolylineElement;
  points: InkPoint[];
}

function normalizedPoint(event: MouseEvent, pageBox: DOMRect): InkPoint | undefined {
  if (pageBox.width <= 0 || pageBox.height <= 0) return undefined;
  return {
    x: clamp(Number(((event.clientX - pageBox.left) / pageBox.width).toFixed(5)), 0, 1),
    y: clamp(Number(((event.clientY - pageBox.top) / pageBox.height).toFixed(5)), 0, 1),
  };
}

function pointsAttr(points: readonly InkPoint[]): string {
  return points.map((p) => `${p.x},${p.y}`).join(" ");
}

export interface PdfInkDrawOptions {
  containerRef: MaybeRefOrGetter<HTMLDivElement | null>;
  inkMode: MaybeRefOrGetter<boolean>;
  getColor: () => string;
  getStrokeWidth: () => number;
  onComplete: (pageNumber: number, strokes: InkStroke[]) => void;
}

/** Captures freehand ink strokes in normalized [0..1] PDF page coordinates without mutating the PDF file. */
export function usePdfInkDraw(options: PdfInkDrawOptions) {
  const { containerRef, inkMode, getColor, getStrokeWidth, onComplete } = options;
  let active: ActiveInkDraw | undefined;

  function onMouseMove(event: MouseEvent) {
    if (!active || active.points.length >= MAX_STROKE_POINTS) return;
    const next = normalizedPoint(event, active.pageElement.getBoundingClientRect());
    if (!next) return;
    const last = active.points.at(-1);
    if (last && Math.hypot(next.x - last.x, next.y - last.y) < MIN_POINT_DELTA) return;
    active.points.push(next);
    active.polyline.setAttribute("points", pointsAttr(active.points));
  }

  function cancel() {
    globalThis.removeEventListener("mousemove", onMouseMove);
    globalThis.removeEventListener("mouseup", finishDraw);
    active?.svg.remove();
    active = undefined;
  }

  function finishDraw() {
    globalThis.removeEventListener("mousemove", onMouseMove);
    globalThis.removeEventListener("mouseup", finishDraw);
    const current = active;
    active = undefined;
    if (!current) return;
    current.svg.remove();
    if (current.points.length >= 2) {
      onComplete(current.pageNumber, [{ points: current.points }]);
    }
  }

  function onMouseDown(event: MouseEvent) {
    if (event.button !== 0 || !toValue(inkMode)) return;
    cancel();
    const target = event.target instanceof Element ? event.target : null;
    const pageElement = target?.closest<HTMLElement>(".page[data-page-number]");
    if (!pageElement || !toValue(containerRef)) return;
    const pageNumber = Number(pageElement.dataset.pageNumber);
    if (!Number.isInteger(pageNumber) || pageNumber <= 0) return;
    const start = normalizedPoint(event, pageElement.getBoundingClientRect());
    if (!start) return;
    event.preventDefault();
    event.stopPropagation();

    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 1 1");
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("class", "knovum-pdf-ink-preview");
    const polyline = document.createElementNS(SVG_NS, "polyline");
    polyline.setAttribute("fill", "none");
    polyline.setAttribute("stroke", getColor());
    polyline.setAttribute("stroke-width", String(getStrokeWidth()));
    polyline.setAttribute("stroke-linecap", "round");
    polyline.setAttribute("stroke-linejoin", "round");
    polyline.setAttribute("vector-effect", "non-scaling-stroke");
    polyline.setAttribute("points", pointsAttr([start]));
    svg.append(polyline);
    pageElement.append(svg);

    active = { pageNumber, pageElement, svg, polyline, points: [start] };
    globalThis.addEventListener("mousemove", onMouseMove);
    globalThis.addEventListener("mouseup", finishDraw);
  }

  watch(
    () => toValue(inkMode),
    (enabled) => {
      if (!enabled) cancel();
    },
  );
  onBeforeUnmount(cancel);

  return { onMouseDown };
}
