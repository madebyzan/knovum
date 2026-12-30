<script setup lang="ts">
import { computed } from "vue";

import type { ConversationMessageAttachment } from "../../../../shared/contracts/generated/spaces/ConversationMessageAttachment";
import { useSpaceStore } from "../../session/space-store";
import { conversationNodePicture } from "../conversation-node-picture";
import SpaceConversationAttachmentFace from "./SpaceConversationAttachmentFace.vue";

const props = defineProps<{ attachment: ConversationMessageAttachment }>();
const store = useSpaceStore();
const thumbnail = computed(() => {
  const attachment = props.attachment;
  if (attachment.source === "file") return attachment.thumbnail;
  return conversationNodePicture(store.nodes.find(({ id }) => id === attachment.nodeId)) || null;
});

function openSource() {
  if (props.attachment.source === "node") store.requestReveal([props.attachment.nodeId], "focus");
}
</script>

<template>
  <component
    :is="attachment.source === 'node' ? 'button' : 'div'"
    :type="attachment.source === 'node' ? 'button' : undefined"
    class="flex max-w-full shrink-0 items-center overflow-hidden rounded-md border border-stroke-divider transition-colors duration-100 ease-standard focus-visible:outline-2 focus-visible:outline-stroke-focus"
    :class="[
      attachment.kind === 'image' ? 'p-0' : 'h-7 px-2',
      attachment.source === 'node'
        ? 'bg-surface-accent-subtle enabled:hover:bg-surface-selected enabled:active:bg-surface-selected'
        : 'bg-surface-muted',
    ]"
    :aria-label="attachment.title"
    :title="attachment.title"
    @click="openSource"
  >
    <SpaceConversationAttachmentFace
      :title="attachment.title"
      :image="attachment.kind === 'image'"
      :thumbnail="thumbnail"
      :linked="attachment.source === 'node'"
    />
  </component>
</template>
