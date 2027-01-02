import { useQuery, useQueryClient } from "@tanstack/vue-query";
import { computed, toValue, type MaybeRefOrGetter } from "vue";
import { useI18n } from "vue-i18n";

import { getErrorMessage } from "../../../foundation/errors/error-format";
import type { AnnotationKind } from "../../../shared/contracts/generated/spaces/AnnotationKind";
import type { AnnotationStyle } from "../../../shared/contracts/generated/spaces/AnnotationStyle";
import type { StrictOmit } from "../../../shared/contracts/strict-omit";
import { toast } from "../../../shared/ui/toast";
import {
  createNodeAnnotation,
  deleteNodeAnnotation,
  listNodeAnnotations,
  updateNodeAnnotation,
  type SpaceNodeAnnotation,
  type UpdateSpaceAnnotationInput,
} from "../canvas/host/annotations/annotation-operations";
import { currentSourceRevision } from "../model/knowledge/provenance";
import type { KnowledgeLocation } from "../model/knowledge/schema/chunk";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import { getCanvasEditorSession } from "../session/canvas/editor-session";
import { addPassageNode } from "../session/import/passage-capture";
import { noteFromPlainText } from "../session/import/text-import";
import { buildSourceReaderLocator } from "../session/source-reader-target";
import { useSpaceStore } from "../session/space-store";

export interface CreateAnnotationDraft {
  kind: AnnotationKind;
  location: KnowledgeLocation;
  quote?: string;
  body?: string;
  style?: AnnotationStyle;
}

function nodeAnnotationsQueryKey(spaceId: string, nodeId: string) {
  return ["spaces", spaceId, "node-annotations", nodeId] as const;
}

function promotedNoteText(annotation: SpaceNodeAnnotation): string {
  const quote = annotation.quote.trim();
  const body = annotation.body.trim();
  if (quote && body) return `> ${quote}\n\n${body}`;
  return body || quote;
}

function buildCreateInput(spaceId: string, node: SpaceCanvasNode, draft: CreateAnnotationDraft) {
  const quote = draft.quote?.trim() ?? "";
  const body = draft.body?.trim() ?? "";
  const locator = buildSourceReaderLocator(node.data, draft.location, quote || undefined);
  return {
    id: crypto.randomUUID(),
    spaceId,
    nodeId: node.id,
    sourceRevision: currentSourceRevision(node.data) ?? locator.sourceRevision,
    kind: draft.kind,
    locator,
    quote,
    body,
    style: draft.style ?? {},
  };
}

/** Shared TanStack Query controller for persistent, non-destructive reading annotations on a Space node. */
export function useNodeAnnotations(sourceNode: MaybeRefOrGetter<SpaceCanvasNode | undefined>) {
  const store = useSpaceStore();
  const queryClient = useQueryClient();
  const { t } = useI18n();
  const node = computed(() => toValue(sourceNode));
  const spaceId = computed(() => store.activeSpaceId ?? "");
  const nodeId = computed(() => node.value?.id ?? "");

  const query = useQuery(
    computed(() => ({
      queryKey: nodeAnnotationsQueryKey(spaceId.value, nodeId.value),
      enabled: Boolean(spaceId.value && nodeId.value),
      queryFn: () => listNodeAnnotations(spaceId.value, nodeId.value),
    })),
  );

  const annotations = computed<readonly SpaceNodeAnnotation[]>(() => query.data.value ?? []);

  function setCached(
    sid: string,
    nid: string,
    updater: (items: readonly SpaceNodeAnnotation[]) => SpaceNodeAnnotation[],
  ) {
    queryClient.setQueryData<SpaceNodeAnnotation[]>(nodeAnnotationsQueryKey(sid, nid), (prev) =>
      updater(prev ?? []),
    );
  }

  async function createAnnotation(draft: CreateAnnotationDraft): Promise<SpaceNodeAnnotation | undefined> {
    const sid = spaceId.value;
    const current = node.value;
    if (!sid || !current) return undefined;
    try {
      const created = await createNodeAnnotation(buildCreateInput(sid, current, draft));
      setCached(sid, current.id, (items) => [...items, created]);
      return created;
    } catch (caught) {
      toast.error(getErrorMessage(caught));
      return undefined;
    }
  }

  async function updateAnnotation(
    annotationId: string,
    patch: StrictOmit<UpdateSpaceAnnotationInput, "spaceId" | "annotationId">,
  ): Promise<SpaceNodeAnnotation | undefined> {
    const sid = spaceId.value;
    const nid = nodeId.value;
    if (!sid || !nid) return undefined;
    try {
      const updated = await updateNodeAnnotation({ spaceId: sid, annotationId, ...patch });
      setCached(sid, nid, (items) => items.map((item) => (item.id === annotationId ? updated : item)));
      return updated;
    } catch (caught) {
      toast.error(getErrorMessage(caught));
      return undefined;
    }
  }

  async function removeAnnotation(annotationId: string): Promise<boolean> {
    const sid = spaceId.value;
    const nid = nodeId.value;
    if (!sid || !nid) return false;
    try {
      await deleteNodeAnnotation(sid, annotationId);
      setCached(sid, nid, (items) => items.filter((item) => item.id !== annotationId));
      return true;
    } catch (caught) {
      toast.error(getErrorMessage(caught));
      return false;
    }
  }

  async function promoteToCanvasNote(annotation: SpaceNodeAnnotation): Promise<SpaceCanvasNode | undefined> {
    const current = node.value;
    if (!current || !spaceId.value) return undefined;
    const content = promotedNoteText(annotation) || current.data.title;
    try {
      const payload = noteFromPlainText(content, t("spaces.editor.note.new"));
      const created = await addPassageNode(payload, [
        { nodeId: current.id, locator: annotation.locator, quote: annotation.quote || annotation.body },
      ]);
      if (!created) return undefined;
      await updateAnnotation(annotation.id, { promotedNodeId: created.id });
      toast.success(t("spaces.conversation.capture.saved"), {
        action: {
          label: t("spaces.conversation.capture.show"),
          onClick: () => {
            store.requestReveal([created.id], "focus");
            getCanvasEditorSession().selectNodes([created.id]);
          },
        },
      });
      return created;
    } catch (caught) {
      toast.error(getErrorMessage(caught));
      return undefined;
    }
  }

  return {
    annotations,
    loading: computed(() => query.isPending.value),
    createAnnotation,
    updateAnnotation,
    removeAnnotation,
    promoteToCanvasNote,
  };
}
