import { defineStore } from "pinia";
import { computed, readonly, shallowRef, watch } from "vue";

import { registerActiveNodeOperationProvider } from "../../canvas/host/use-node-operation-gate";
import {
  useConversationHandoffStore,
  type ImageCommentContext,
} from "../../session/conversation-handoff-store";
import { useSpaceStore } from "../../session/space-store";

export type ImageCommentMode = "point" | "draw" | "region";
export type { ImageCommentContext };

export const useImageCommentSessionStore = defineStore("spaces-image-comments", () => {
  const space = useSpaceStore();
  const handoff = useConversationHandoffStore();
  const activeNodeId = shallowRef<string>();
  const mode = shallowRef<ImageCommentMode>("point");
  const conversationDraft = computed(() => handoff.imageCommentDraft);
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
    handoff.setImageCommentDraft(nodeId, comment);
  }
  function takeConversationDraft() {
    return handoff.takeImageCommentDraft();
  }
  watch(
    () => space.activeSpaceId,
    () => {
      cancel();
    },
    { flush: "sync" },
  );
  watch(
    () => space.nodes,
    (nodes) => {
      const ids = new Set(nodes.map(({ id }) => id));
      if (activeNodeId.value && !ids.has(activeNodeId.value)) cancel();
    },
    { flush: "sync" },
  );

  return {
    activeNodeId: readonly(activeNodeId),
    mode: readonly(mode),
    conversationDraft,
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
