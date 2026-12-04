import { computed, shallowRef, type ComputedRef, type Ref, type ShallowRef } from "vue";

import type { InkStroke } from "../../../../../../shared/contracts/generated/spaces/InkStroke";
import type { SpaceNodeAnnotation } from "../../../../knowledge/annotations/annotation-operations";
import type { KnowledgeLocation } from "../../../../model/knowledge/schema/chunk";
import type { SpaceCanvasNode } from "../../../../model/nodes/canvas-node";
import type { PdfNormalizedRect } from "../../../../model/reading/pdf-rect-geometry";
import { selectAndRevealSpaceNode } from "../../../../session/canvas/selection-actions";
import { useNodeAnnotations } from "../../../annotations/use-node-annotations";
import type { PdfReaderSession } from "../pdf-editor-params";
import { usePdfAnnotationOverlay } from "./use-pdf-annotation-overlay";
import type { PdfMarkupState } from "./use-pdf-markup";
import { usePdfProvenanceOverlay } from "./use-pdf-provenance-overlay";
import { usePdfSourceLinks, type PdfProvenanceLink } from "./use-pdf-source-links";

export interface PdfReaderAnnotationOptions {
  viewer: ComputedRef<HTMLDivElement | null>;
  getNode: () => SpaceCanvasNode | undefined;
  getPassage: () => string | undefined;
  session: Readonly<ShallowRef<PdfReaderSession | undefined>>;
  markup: PdfMarkupState;
  sidebarOpen: Ref<boolean>;
  sidebarTab: Ref<"thumbnails" | "highlights">;
}

/** Coordinates PDF annotations, provenance overlays, and sidebar jump/creation actions. */
export function usePdfReaderAnnotations(options: PdfReaderAnnotationOptions) {
  const activeAnnotationId = shallowRef<string>();
  const annotations = useNodeAnnotations(options.getNode);
  const sourceLinks = usePdfSourceLinks(() => options.getNode()?.id);

  const provenanceOverlay = usePdfProvenanceOverlay(
    options.viewer,
    sourceLinks.links,
    computed(() => options.getPassage()),
    (targetNodeId) => selectAndRevealSpaceNode(targetNodeId, "focus"),
  );
  const annotationOverlay = usePdfAnnotationOverlay(
    options.viewer,
    annotations.annotations,
    activeAnnotationId,
    (item) => {
      activeAnnotationId.value = item.id;
      options.sidebarOpen.value = true;
      options.sidebarTab.value = "highlights";
    },
  );

  const highlightedPages = computed(() => {
    const pages = new Set(sourceLinks.highlightedPages.value);
    for (const item of annotations.annotations.value) {
      if (item.locator.location.kind === "pdf") pages.add(item.locator.location.page);
    }
    return pages;
  });

  function syncPage(page: number) {
    provenanceOverlay.syncPage(page);
    annotationOverlay.syncPage(page);
  }

  function jumpLink(link: PdfProvenanceLink) {
    options.session.value?.navigate(link.page, link.targetKind === "image" ? undefined : link.quote);
  }

  function jumpAnnotation(item: SpaceNodeAnnotation) {
    activeAnnotationId.value = item.id;
    if (item.locator.location.kind === "pdf") {
      options.session.value?.navigate(item.locator.location.page, item.quote || undefined);
    }
  }

  async function handleTextAnnotate(location: KnowledgeLocation, quote: string) {
    const kind = options.markup.tool.value === "comment" ? "comment" : "highlight";
    const created = await annotations.createAnnotation({
      kind,
      location,
      quote,
      style: { color: options.markup.highlightColor.value },
    });
    if (created && kind === "comment") {
      activeAnnotationId.value = created.id;
      options.sidebarOpen.value = true;
      options.sidebarTab.value = "highlights";
    }
  }

  async function handleAreaAnnotate(page: number, rect: PdfNormalizedRect) {
    const created = await annotations.createAnnotation({
      kind: "area",
      location: { kind: "pdf", page, rects: [rect] },
      style: { color: options.markup.highlightColor.value },
    });
    if (created) {
      activeAnnotationId.value = created.id;
      options.sidebarOpen.value = true;
      options.sidebarTab.value = "highlights";
    }
  }

  function handleInkComplete(page: number, strokes: InkStroke[]) {
    void annotations.createAnnotation({
      kind: "ink",
      location: { kind: "pdf", page },
      style: {
        color: options.markup.inkColor.value,
        strokeWidth: options.markup.inkWidth.value,
        inkStrokes: strokes,
      },
    });
  }

  return {
    annotations,
    sourceLinks,
    activeAnnotationId,
    highlightedPages,
    syncPage,
    jumpLink,
    jumpAnnotation,
    handleTextAnnotate,
    handleAreaAnnotate,
    handleInkComplete,
  };
}
