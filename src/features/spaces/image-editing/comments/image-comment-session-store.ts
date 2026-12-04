import { defineStore } from "pinia";
import { readonly, shallowRef, watch } from "vue";

import { registerActiveNodeOperationProvider } from "../../canvas/host/use-node-operation-gate";
import type { SpaceImageComment } from "../../model/nodes/node-payload";
import { useSpaceStore } from "../../session/space-store";

export type ImageCommentMode = "point" | "draw" | "region";
export type ImageCommentContext = Pick<SpaceImageComment, "x" | "y" | "shape" | "text">;

export const useImageCommentSessionStore = defineStore("spaces-image-comments", () => {
  const space = useSpaceStore();
  const activeNodeId = shallowRef<string>();
  const mode = shallowRef<ImageCommentMode>("point");
  const conversationDraft = shallowRef<{ nodeId: string; comment: ImageCommentContext }>();
  function begin(nodeId: string) {
    activeNodeId.value = nodeId;
    mode.value = "point";
  }
  function cancel() {
    activeNodeId.value = undefined;
  }
  function setMode(value: ImageCommentMode) {
    mode.value = value;
  }
  function addToConversation(nodeId: string, comment: ImageCommentContext) {
    const { x, y, shape, text } = comment;
    conversationDraft.value = { nodeId, comment: { x, y, text, ...(shape ? { shape } : {}) } };
  }
  function takeConversationDraft() {
    const draft = conversationDraft.value;
    conversationDraft.value = undefined;
    return draft;
  }
  watch(
    () => space.activeSpaceId,
    () => {
      cancel();
      conversationDraft.value = undefined;
    },
    { flush: "sync" },
  );
  watch(
    () => space.nodes,
    (nodes) => {
      const ids = new Set(nodes.map(({ id }) => id));
      if (activeNodeId.value && !ids.has(activeNodeId.value)) cancel();
      if (conversationDraft.value && !ids.has(conversationDraft.value.nodeId))
        conversationDraft.value = undefined;
    },
    { flush: "sync" },
  );

  return {
    activeNodeId: readonly(activeNodeId),
    mode: readonly(mode),
    conversationDraft: readonly(conversationDraft),
    begin,
    cancel,
    setMode,
    addToConversation,
    takeConversationDraft,
  };
});

registerActiveNodeOperationProvider("image-comment", () => {
  const nodeId = useImageCommentSessionStore().activeNodeId;
  return nodeId ? { kind: "image-comment", nodeId } : undefined;
});
