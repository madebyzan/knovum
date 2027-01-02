import { basename } from "pathe";
import { computed, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { decodeAppError } from "../../../foundation/errors/app-error";
import { getErrorMessage } from "../../../foundation/errors/error-format";
import type { ConversationAttachment } from "../../../shared/contracts/generated/spaces/ConversationAttachment";
import { currentSelectionRoots } from "../canvas/core/selection-roots";
import { createStructureIndex } from "../model/structure/structure-index";
import { contentNodeIdsWithin } from "../model/structure/structure-queries";
import { activeSurfaceContextNodeIds, resolveActiveSurfaceContext } from "../session/active-surface-context";
import { getCanvasEditorSession } from "../session/canvas/editor-session";
import { useSpaceStore } from "../session/space-store";
import {
  attachmentKey,
  reconcileNodeAttachmentRevisions,
  type ConversationAttachmentCandidatePresentation,
  type ConversationAttachmentPresentation,
} from "./conversation-attachment-presentation";
import { conversationNodePicture } from "./conversation-node-picture";
import { chooseConversationUploads, inspectConversationUploads } from "./conversation-uploads";
import { previewConversationAttachment } from "./preview-conversation-attachment";
import { isConversationImagePath, useConversationImagePreviews } from "./use-conversation-image-previews";

function attachmentErrorLabelKey(error: unknown) {
  const code = decodeAppError(error)?.code;
  const labelKeyByCode: Readonly<Record<string, string>> = {
    conversation_context_limit: "spaces.conversation.attachments.limit",
    conversation_upload_size: "spaces.conversation.uploads.sizeError",
    conversation_upload_unsupported: "spaces.conversation.uploads.typeError",
    conversation_upload_invalid: "spaces.conversation.uploads.invalidError",
    conversation_upload_unauthorized: "spaces.conversation.uploads.permissionError",
  };
  return code ? labelKeyByCode[code] : undefined;
}

export function useConversationAttachments() {
  const { t } = useI18n();
  const canvas = getCanvasEditorSession();
  const store = useSpaceStore();
  const attachments = shallowRef<ConversationAttachment[]>([]);
  const imagePreview = useConversationImagePreviews(attachments);
  const pickingFiles = shallowRef(false);
  const attachmentError = shallowRef<string>();
  const canvasSelectedNodeIds = computed(() => {
    if (!canvas.selection.value.nodeIds.length && !canvas.selection.value.structureNodeIds.length)
      return [] as string[];
    const index = createStructureIndex(store.editSnapshot.structure);
    const roots = currentSelectionRoots(
      canvas.selection.value.nodeIds,
      canvas.selection.value.structureNodeIds,
      index,
    );
    return contentNodeIdsWithin(
      roots.map(({ id }) => id),
      index,
    );
  });
  const activeSurfaceContext = computed(() =>
    resolveActiveSurfaceContext(store.surface, store.activeSpaceId, canvasSelectedNodeIds.value),
  );
  const selectedSourceNodeIds = computed(
    () => new Set(activeSurfaceContextNodeIds(activeSurfaceContext.value)),
  );
  const visibleAttachments = computed<ConversationAttachmentPresentation[]>(() =>
    attachments.value.map((attachment) => {
      if (attachment.kind === "file")
        return {
          key: `file:${attachment.path}`,
          kind: attachment.kind,
          title: basename(attachment.path),
          isImage: isConversationImagePath(attachment.path),
          previewSource: imagePreview(attachment),
        };
      const node = store.nodes.find(({ id }) => id === attachment.nodeId);
      return {
        key: `node:${attachment.nodeId}`,
        kind: attachment.kind,
        title: node?.data.title ?? attachment.nodeId,
        isImage: node?.data.kind === "image",
        previewSource: conversationNodePicture(node),
      };
    }),
  );
  const attachmentCandidates = computed<ConversationAttachmentCandidatePresentation[]>(() => {
    const attachedIds = new Set(
      attachments.value.flatMap((item) => (item.kind === "node" ? [item.nodeId] : [])),
    );
    return store.nodes
      .filter((node) => Boolean(node.data.knowledgeRevision ?? node.data.sourceRevision))
      .map((node) => ({
        nodeId: node.id,
        title: node.data.title,
        previewSource: conversationNodePicture(node),
        selected: selectedSourceNodeIds.value.has(node.id),
        attached: attachedIds.has(node.id),
      }));
  });

  function addSelectedAttachments() {
    addNodeAttachments([...selectedSourceNodeIds.value]);
  }

  function commitAttachments(next: Map<string, ConversationAttachment>) {
    if (next.size > 32) {
      attachmentError.value = t("spaces.conversation.attachments.limit");
      return;
    }
    attachmentError.value = undefined;
    attachments.value = [...next.values()];
  }

  function addNodeAttachments(nodeIds: readonly string[]) {
    const selected = new Set(nodeIds);
    const next = new Map(attachments.value.map((item) => [attachmentKey(item), item]));
    for (const node of store.nodes) {
      if (!selected.has(node.id)) continue;
      const revision = node.data.knowledgeRevision ?? node.data.sourceRevision;
      if (revision)
        next.set(`node:${node.id}`, {
          kind: "node",
          nodeId: node.id,
          sourceRevision: revision,
          role: "source",
        });
    }
    commitAttachments(next);
  }

  async function chooseFiles(isCurrent: () => boolean, paths?: readonly string[]) {
    if (pickingFiles.value) return;
    pickingFiles.value = true;
    attachmentError.value = undefined;
    try {
      const files = await (paths ? inspectConversationUploads(paths) : chooseConversationUploads());
      if (!isCurrent()) return;
      const next = new Map(attachments.value.map((item) => [attachmentKey(item), item]));
      for (const file of files)
        next.set(`file:${file.path}`, { kind: "file", path: file.path, sourceRevision: file.sourceRevision });
      commitAttachments(next);
    } catch (error) {
      if (!isCurrent()) return;
      const labelKey = attachmentErrorLabelKey(error);
      attachmentError.value = labelKey ? t(labelKey) : getErrorMessage(error);
    } finally {
      pickingFiles.value = false;
    }
  }

  function removeAttachment(key: string) {
    attachments.value = attachments.value.filter((item) => attachmentKey(item) !== key);
    attachmentError.value = undefined;
  }

  watch(
    () => store.nodes,
    (nodes) => {
      const updated = reconcileNodeAttachmentRevisions(attachments.value, nodes);
      if (updated) attachments.value = updated;
    },
  );

  return {
    attachments,
    visibleAttachments,
    attachmentCandidates,
    attachmentError,
    pickingFiles,
    addSelectedAttachments,
    addNodeAttachments,
    chooseFiles,
    removeAttachment,
    previewAttachment: (key: string) => previewConversationAttachment(attachments.value, key),
  };
}
