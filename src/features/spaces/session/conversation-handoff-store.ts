import { defineStore } from "pinia";
import { readonly, shallowRef, watch } from "vue";

import type { SpaceImageComment } from "../model/nodes/node-payload";
import { useSpaceStore } from "./space-store";

export type ImageCommentContext = Pick<SpaceImageComment, "x" | "y" | "shape" | "text">;

export interface ImageCommentConversationDraft {
  readonly nodeId: string;
  readonly comment: ImageCommentContext;
}

export interface PassageFollowUpDraft {
  readonly nodeId: string;
  readonly text: string;
}

/**
 * Ephemeral L2 handoff channel for passing contextual drafts from image editing and reading
 * into the conversation composer without introducing cross-slice L3 coupling.
 */
export const useConversationHandoffStore = defineStore("spaces-conversation-handoff", () => {
  const space = useSpaceStore();
  const imageCommentDraft = shallowRef<ImageCommentConversationDraft>();
  const passageFollowUp = shallowRef<PassageFollowUpDraft>();

  function setImageCommentDraft(nodeId: string, comment: ImageCommentContext) {
    const { x, y, shape, text } = comment;
    imageCommentDraft.value = { nodeId, comment: { x, y, text, ...(shape ? { shape } : {}) } };
  }

  function takeImageCommentDraft() {
    const draft = imageCommentDraft.value;
    imageCommentDraft.value = undefined;
    return draft;
  }

  function queuePassageFollowUp(nodeId: string, text: string) {
    passageFollowUp.value = { nodeId, text };
  }

  function takePassageFollowUp() {
    const draft = passageFollowUp.value;
    passageFollowUp.value = undefined;
    return draft;
  }

  watch(
    () => space.activeSpaceId,
    () => {
      imageCommentDraft.value = undefined;
      passageFollowUp.value = undefined;
    },
    { flush: "sync" },
  );

  watch(
    () => space.nodes,
    (nodes) => {
      const ids = new Set(nodes.map(({ id }) => id));
      if (imageCommentDraft.value && !ids.has(imageCommentDraft.value.nodeId)) {
        imageCommentDraft.value = undefined;
      }
      if (passageFollowUp.value && !ids.has(passageFollowUp.value.nodeId)) {
        passageFollowUp.value = undefined;
      }
    },
    { flush: "sync" },
  );

  return {
    imageCommentDraft: readonly(imageCommentDraft),
    passageFollowUp: readonly(passageFollowUp),
    setImageCommentDraft,
    takeImageCommentDraft,
    queuePassageFollowUp,
    takePassageFollowUp,
  };
});
