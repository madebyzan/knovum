import { computed, toValue, type MaybeRefOrGetter } from "vue";
import { useI18n } from "vue-i18n";

import { getErrorMessage } from "../../../foundation/errors/error-format";
import { toast } from "../../../shared/ui/toast";
import type { CanvasPoint } from "../canvas/core/contracts/canvas-editor-port";
import { useCanvasSelectionProjection } from "../canvas/host/use-canvas-selection-projection";
import { useNodeOperationGate } from "../canvas/host/use-node-operation-gate";
import { markdownFromAnswer, type AnswerPassage } from "../model/conversations/answer-capture";
import type { ProvenanceSource } from "../model/knowledge/provenance";
import type { GroundedCitation } from "../model/knowledge/schema/grounded-citation";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import { truncateUtf16 } from "../model/text";
import { getActiveDocumentInsertTarget } from "../session/active-surface-context";
import { currentCanvasEditor, getCanvasEditorSession } from "../session/canvas/editor-session";
import { acceptsPassage, addPassageNode, appendPassage } from "../session/import/passage-capture";
import { noteFromPlainText } from "../session/import/text-import";
import { useSpaceStore } from "../session/space-store";

const TITLE_UNITS = 40;

/**
 * Bridges finished AI answers back into whichever main surface is active:
 * - Canvas: creates a provenance-linked Canvas card or appends to a selected Canvas note.
 * - Document editor: inserts directly into the live open Markdown/note editor (undoable).
 * - Publish workbench: disables Canvas-only writes so no broken actions appear.
 */
export function useAnswerCapture(citations: MaybeRefOrGetter<readonly GroundedCitation[]>) {
  const store = useSpaceStore();
  const gate = useNodeOperationGate();
  const { selectedNodes } = useCanvasSelectionProjection(() => store.nodes);
  const { t } = useI18n();

  const activeDocumentTarget = computed(() =>
    store.surface.kind === "document" ? getActiveDocumentInsertTarget(store.surface.nodeId) : undefined,
  );
  const canSaveToCanvas = computed(() => Boolean(store.activeSpaceId) && gate.allows("create"));
  const canCaptureAnswer = computed(() => canSaveToCanvas.value || Boolean(activeDocumentTarget.value));
  const captureAnswerLabel = computed(() => {
    const docTarget = activeDocumentTarget.value;
    if (docTarget) {
      return t("spaces.conversation.capture.insertIntoDocument", {
        title: truncateUtf16(docTarget.getTitle(), TITLE_UNITS),
      });
    }
    return t("spaces.conversation.capture.saveAnswer");
  });

  const appendTarget = computed(() => {
    const docTarget = activeDocumentTarget.value;
    if (docTarget) {
      return { id: docTarget.nodeId, title: truncateUtf16(docTarget.getTitle(), TITLE_UNITS), live: true };
    }
    const [node, ...others] = selectedNodes.value;
    if (!node || others.length || !acceptsPassage(node.data) || !gate.allows("edit")) return undefined;
    return { id: node.id, title: truncateUtf16(node.data.title, TITLE_UNITS), live: false };
  });

  function sources(indexes?: readonly number[]): ProvenanceSource[] {
    return toValue(citations).flatMap((citation) =>
      citation.state === "current" && (!indexes || indexes.includes(citation.index))
        ? [{ nodeId: citation.nodeId, locator: citation.locator, quote: citation.quote }]
        : [],
    );
  }

  function show(nodeId: string) {
    store.requestReveal([nodeId], "focus");
    getCanvasEditorSession().selectNodes([nodeId]);
  }

  async function report(
    work: () => Promise<SpaceCanvasNode | undefined>,
    message: (title: string) => string,
  ) {
    try {
      const node = await work();
      if (!node) return;
      toast.success(message(truncateUtf16(node.data.title, TITLE_UNITS)), {
        action: { label: t("spaces.conversation.capture.show"), onClick: () => show(node.id) },
      });
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }

  function insertIntoOpenDocument(markdown: string): boolean {
    const docTarget = activeDocumentTarget.value;
    if (!docTarget) return false;
    if (!docTarget.insertMarkdown(markdown)) return false;
    toast.success(
      t("spaces.conversation.capture.insertedIntoDocument", {
        title: truncateUtf16(docTarget.getTitle(), TITLE_UNITS),
      }),
    );
    return true;
  }

  return {
    canSave: canSaveToCanvas,
    canCaptureAnswer,
    captureAnswerLabel,
    appendTarget,
    async saveAnswer(markdown: string) {
      if (insertIntoOpenDocument(markdown)) return;
      if (!canSaveToCanvas.value) return;
      const payload = markdownFromAnswer(markdown, t("spaces.editor.markdown.untitled"));
      await report(
        () => addPassageNode(payload, sources()),
        () => t("spaces.conversation.capture.saved"),
      );
    },
    async saveSelection(passage: AnswerPassage, point?: CanvasPoint) {
      if (!canSaveToCanvas.value) return;
      const payload = noteFromPlainText(passage.text, t("spaces.editor.note.new"));
      await report(
        () => addPassageNode(payload, sources(passage.citations), point),
        () => t("spaces.conversation.capture.saved"),
      );
    },
    async appendSelection(passage: AnswerPassage) {
      const target = appendTarget.value;
      if (!target) return;
      if (target.live) {
        insertIntoOpenDocument(passage.text);
        return;
      }
      await report(
        () => appendPassage(target.id, passage.text, sources(passage.citations)),
        (title) => t("spaces.conversation.capture.appended", { title }),
      );
    },
    canvasPointAt: (point: CanvasPoint) =>
      canSaveToCanvas.value ? currentCanvasEditor()?.canvasPointAt(point) : undefined,
  };
}
