import { computed, toValue, watch, type MaybeRefOrGetter } from "vue";

import type { SpaceNodeAnnotation } from "../../../../canvas/host/annotations/annotation-operations";
import {
  DEFAULT_AREA_COLOR,
  DEFAULT_HIGHLIGHT_COLOR,
  DEFAULT_INK_COLOR,
  hexToRgba,
} from "../../../../canvas/host/annotations/annotation-palette";

const LAYER_CLASS = "knovum-pdf-annotation-layer";
const SVG_NS = "http://www.w3.org/2000/svg";

function buildRectMark(
  annotation: SpaceNodeAnnotation,
  rect: { x: number; y: number; width: number; height: number },
  activeId: string | undefined,
  onSelect: (annotation: SpaceNodeAnnotation) => void,
): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  const isArea = annotation.kind === "area";
  const color = annotation.style.color ?? (isArea ? DEFAULT_AREA_COLOR : DEFAULT_HIGHLIGHT_COLOR);
  button.className = isArea ? "knovum-pdf-annotation-area" : "knovum-pdf-annotation-mark";
  button.dataset.readerIgnoreSelection = "";
  if (annotation.id === activeId) button.dataset.active = "true";
  if (annotation.kind === "comment" || annotation.body.trim()) button.dataset.hasComment = "true";
  button.style.setProperty("--annotation-accent", color);
  button.style.backgroundColor = hexToRgba(color, isArea ? 0.14 : 0.36);
  button.style.left = `${rect.x * 100}%`;
  button.style.top = `${rect.y * 100}%`;
  button.style.width = `${rect.width * 100}%`;
  button.style.height = `${rect.height * 100}%`;
  button.title = annotation.body || annotation.quote;
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    onSelect(annotation);
  });
  return button;
}

function buildInkOverlay(
  annotation: SpaceNodeAnnotation,
  onSelect: (annotation: SpaceNodeAnnotation) => void,
): SVGSVGElement | undefined {
  const strokes = annotation.style.inkStrokes;
  if (!strokes?.length) return undefined;
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 1 1");
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("class", "knovum-pdf-ink-svg");
  const color = annotation.style.color ?? DEFAULT_INK_COLOR;
  const width = annotation.style.strokeWidth ?? 4;
  for (const stroke of strokes) {
    if (stroke.points.length < 2) continue;
    const polyline = document.createElementNS(SVG_NS, "polyline");
    polyline.setAttribute("class", "knovum-pdf-ink-hit");
    polyline.setAttribute("fill", "none");
    polyline.setAttribute("stroke", color);
    polyline.setAttribute("stroke-width", String(width));
    polyline.setAttribute("stroke-linecap", "round");
    polyline.setAttribute("stroke-linejoin", "round");
    polyline.setAttribute("vector-effect", "non-scaling-stroke");
    polyline.setAttribute("points", stroke.points.map((p) => `${p.x},${p.y}`).join(" "));
    polyline.addEventListener("click", (event) => {
      event.stopPropagation();
      onSelect(annotation);
    });
    svg.append(polyline);
  }
  return svg;
}

function appendAnnotationToLayer(
  layer: HTMLDivElement,
  item: SpaceNodeAnnotation,
  activeId: string | undefined,
  onSelect: (annotation: SpaceNodeAnnotation) => void,
) {
  if (item.kind === "ink") {
    const svg = buildInkOverlay(item, onSelect);
    if (svg) layer.append(svg);
    return;
  }
  if (item.locator.location.kind !== "pdf") return;
  for (const rect of item.locator.location.rects ?? []) {
    layer.append(buildRectMark(item, rect, activeId, onSelect));
  }
}

/** Renders persistent non-destructive Knovum annotations (highlight, comment, area, ink) onto pdf.js pages. */
export function usePdfAnnotationOverlay(
  viewerRef: MaybeRefOrGetter<HTMLDivElement | null>,
  annotations: MaybeRefOrGetter<readonly SpaceNodeAnnotation[]>,
  activeAnnotationId: MaybeRefOrGetter<string | undefined>,
  onSelectAnnotation: (annotation: SpaceNodeAnnotation) => void,
) {
  const byPage = computed(() => {
    const grouped = new Map<number, SpaceNodeAnnotation[]>();
    for (const annotation of toValue(annotations)) {
      if (annotation.locator.location.kind !== "pdf") continue;
      const page = annotation.locator.location.page;
      const bucket = grouped.get(page);
      if (bucket) bucket.push(annotation);
      else grouped.set(page, [annotation]);
    }
    return grouped;
  });

  function syncPageElement(pageEl: HTMLElement, pageNumber: number) {
    const existing = pageEl.querySelector(`.${LAYER_CLASS}`);
    const pageItems = byPage.value.get(pageNumber);
    if (!pageItems?.length) {
      existing?.remove();
      return;
    }
    existing?.remove();
    const layer = document.createElement("div");
    layer.className = LAYER_CLASS;
    layer.dataset.readerIgnoreSelection = "";
    const activeId = toValue(activeAnnotationId);
    for (const item of pageItems) {
      appendAnnotationToLayer(layer, item, activeId, onSelectAnnotation);
    }
    pageEl.append(layer);
  }

  function syncPage(pageNumber: number) {
    const viewer = toValue(viewerRef);
    if (!viewer) return;
    const pageEl = viewer.querySelector<HTMLElement>(`.page[data-page-number="${pageNumber}"]`);
    if (!pageEl) return;
    syncPageElement(pageEl, pageNumber);
  }

  function syncAllRenderedPages() {
    const viewer = toValue(viewerRef);
    if (!viewer) return;
    for (const pageEl of viewer.querySelectorAll<HTMLElement>(".page[data-page-number]")) {
      const page = Number(pageEl.dataset.pageNumber);
      if (Number.isInteger(page) && page > 0) syncPageElement(pageEl, page);
    }
  }

  watch([() => toValue(annotations), () => toValue(activeAnnotationId)], () => syncAllRenderedPages(), {
    flush: "post",
  });

  return { syncPage, syncAllRenderedPages };
}
