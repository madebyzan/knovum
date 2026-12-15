import { computed, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

import { usePointerDrag } from "../../../../shared/ui/use-pointer-drag";
import type { KnowledgeLocation } from "../../model/knowledge/schema/chunk";
import type { KnowledgeChunk } from "../../model/knowledge/schema/persisted-chunk";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import {
  resolveChunkRangeLocation,
  resolveMediaRangeLocation,
  resolvePdfRangeLocation,
  resolveProseRangeLocation,
  resolveSlideRangeLocation,
  resolveWebsiteRangeLocation,
} from "../../model/reading/reader-location-resolvers";
import {
  defaultSourceLocation,
  type SourceReaderKind,
  type SourceReaderPane,
  type SourceReadingTarget,
} from "../../session/source-reader-target";
import { isSpreadsheetPayload } from "../spreadsheet-sheet-projection";
import { useNodeAnnotations } from "../use-node-annotations";
import { useReaderCapture, type ReaderDropTarget } from "./use-reader-capture";
import {
  useReaderSelection,
  type SourceReaderPassage,
  type SurfaceSelectionState,
} from "./use-reader-selection";

export interface ReaderPrimaryInteractionsOptions {
  isCanvasHost: boolean;
  body: MaybeRefOrGetter<HTMLElement | null>;
  sourceNode: MaybeRefOrGetter<SpaceCanvasNode | undefined>;
  readerKind: MaybeRefOrGetter<SourceReaderKind | undefined>;
  target: MaybeRefOrGetter<SourceReadingTarget | undefined>;
  activePane: MaybeRefOrGetter<SourceReaderPane>;
  chunks: MaybeRefOrGetter<readonly KnowledgeChunk[]>;
}

/** Coordinates passage selection, pointer drag-to-canvas capture, and annotation actions for the Primary Reader. */
export function useReaderPrimaryInteractions(options: ReaderPrimaryInteractionsOptions) {
  const currentPdfPage = shallowRef(1);
  const surfaceSelection = shallowRef<SurfaceSelectionState>();

  function resolveLocation(range: Range, hostEl: HTMLElement): KnowledgeLocation | undefined {
    const kind = toValue(options.readerKind);
    const node = toValue(options.sourceNode);
    if (!kind || !node) return undefined;
    if (kind === "pdf") return resolvePdfRangeLocation(range, currentPdfPage.value);
    if (kind === "slides") return resolveSlideRangeLocation(range);
    if (kind === "website") return resolveWebsiteRangeLocation(range);
    if (kind === "media") return resolveMediaRangeLocation(range, hostEl);
    if (kind === "markdown" || kind === "note") return resolveProseRangeLocation(range, kind);
    return resolveChunkRangeLocation(range, toValue(options.chunks), defaultSourceLocation(node.data));
  }

  const selection = useReaderSelection(options.body, resolveLocation, () => options.isCanvasHost);
  const capture = useReaderCapture(options.sourceNode);
  const annotations = useNodeAnnotations(options.sourceNode);
  const canAnnotate = computed(() => {
    if (toValue(options.readerKind) === "pdf") return true;
    const node = toValue(options.sourceNode);
    return Boolean(node && isSpreadsheetPayload(node.data));
  });
  const activePassage = computed(() => surfaceSelection.value?.passage ?? selection.passage.value);
  const activeAnchor = computed(() => surfaceSelection.value?.anchor ?? selection.anchor.value);

  function clearAllSelections() {
    selection.clear();
    surfaceSelection.value?.clear?.();
    surfaceSelection.value = undefined;
  }

  watch(
    [
      () => toValue(options.sourceNode)?.id,
      () => toValue(options.target)?.nonce,
      () => toValue(options.activePane),
    ],
    () => {
      clearAllSelections();
      const target = toValue(options.target);
      if (target?.viewState?.kind === "pdf") {
        currentPdfPage.value = target.viewState.page;
      } else if (target?.locator?.location.kind === "pdf") {
        currentPdfPage.value = target.locator.location.page;
      } else {
        currentPdfPage.value = 1;
      }
    },
  );

  const drag = usePointerDrag<SourceReaderPassage, ReaderDropTarget>({
    targetAt: capture.dropTargetAt,
    tap: clearAllSelections,
    drop: (passage, dropTarget) => {
      clearAllSelections();
      return dropTarget.kind === "append"
        ? capture.appendToNode(passage, dropTarget.nodeId)
        : capture.createNote(passage, dropTarget.point);
    },
  });

  function onMouseDown(event: MouseEvent) {
    if (!options.isCanvasHost) return;
    const passage = selection.passage.value;
    if (passage && selection.covers({ x: event.clientX, y: event.clientY })) drag.start(event, passage);
  }

  async function runAction(action: (passage: SourceReaderPassage) => unknown) {
    const passage = activePassage.value;
    clearAllSelections();
    if (passage) await action(passage);
  }

  const createNotePassage = () => runAction((passage) => capture.createNote(passage));
  const createEvidencePassage = () => runAction((passage) => capture.createEvidence(passage));
  const highlightPassage = (color: string) =>
    runAction((passage) =>
      annotations.createAnnotation({
        kind: "highlight",
        location: passage.location,
        quote: passage.text,
        style: { color },
      }),
    );
  const commentPassage = (bodyText: string, color: string) =>
    runAction((passage) =>
      annotations.createAnnotation({
        kind: "comment",
        location: passage.location,
        quote: passage.text,
        body: bodyText,
        style: { color },
      }),
    );
  const appendPassage = (targetId?: string) =>
    runAction((passage) => capture.appendToNode(passage, targetId));
  const askAboutPassage = () => runAction((passage) => capture.askAboutPassage(passage));
  const copyPassage = () => runAction((passage) => capture.copyPassage(passage));

  return {
    currentPdfPage,
    surfaceSelection,
    selection,
    capture,
    annotations,
    canAnnotate,
    activeAnchor,
    drag,
    onMouseDown,
    createNotePassage,
    createEvidencePassage,
    highlightPassage,
    commentPassage,
    appendPassage,
    askAboutPassage,
    copyPassage,
  };
}
