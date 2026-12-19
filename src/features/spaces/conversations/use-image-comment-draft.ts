import { compact, partition } from "es-toolkit";
import { watch, type DeepReadonly, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { quotedFollowUp } from "../model/conversations/answer-capture";
import { useConversationHandoffStore, type ImageCommentContext } from "../session/conversation-handoff-store";
import { useSpaceStore } from "../session/space-store";

function percent(value: number) {
  return `${Math.round(value * 1000) / 10}%`;
}

function coordinates(comment: DeepReadonly<ImageCommentContext>) {
  const shape = comment.shape;
  if (shape?.kind === "region") {
    return `x=${percent(shape.x)}, y=${percent(shape.y)}, width=${percent(shape.width)}, height=${percent(shape.height)}`;
  }
  if (shape?.kind === "stroke") {
    const [xs, ys] = partition(shape.points, (_, index) => index % 2 === 0);
    const left = Math.min(...xs);
    const top = Math.min(...ys);
    return `x=${percent(left)}, y=${percent(top)}, width=${percent(Math.max(...xs) - left)}, height=${percent(Math.max(...ys) - top)}`;
  }
  return `x=${percent(comment.x)}, y=${percent(comment.y)}`;
}

export function useImageCommentDraft(
  spaceId: Ref<string | undefined>,
  prompt: Ref<string>,
  addNodeAttachments: (nodeIds: readonly string[]) => void,
) {
  const { t } = useI18n();
  const store = useSpaceStore();
  const handoff = useConversationHandoffStore();
  watch(
    () => handoff.imageCommentDraft,
    (draft) => {
      if (!draft || !spaceId.value || !store.nodes.some(({ id }) => id === draft.nodeId)) return;
      const shape = draft.comment.shape?.kind;
      const kind = shape === "stroke" ? "draw" : (shape ?? "point");
      const context = t("spaces.media.imageComments.conversationContext", {
        kind: t(`spaces.media.imageComments.${kind}`),
        coordinates: coordinates(draft.comment),
        text: draft.comment.text,
      });
      prompt.value = compact([prompt.value.trim(), context]).join("\n\n");
      handoff.takeImageCommentDraft();
    },
    { immediate: true },
  );
  watch(
    () => handoff.passageFollowUp,
    (followUp) => {
      if (!followUp || !spaceId.value || !store.nodes.some(({ id }) => id === followUp.nodeId)) return;
      addNodeAttachments([followUp.nodeId]);
      prompt.value = quotedFollowUp(followUp.text, prompt.value);
      handoff.takePassageFollowUp();
    },
    { immediate: true },
  );
}
