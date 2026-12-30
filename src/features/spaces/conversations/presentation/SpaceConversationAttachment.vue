<script setup lang="ts">
import { X } from "@lucide/vue";
import { computed } from "vue";

import type { ConversationAttachmentPresentation } from "../conversation-attachment-presentation";
import SpaceConversationAttachmentFace from "./SpaceConversationAttachmentFace.vue";

const props = defineProps<{
  attachment: ConversationAttachmentPresentation;
  unresolved?: boolean;
}>();
const emit = defineEmits<{ remove: [key: string]; preview: [key: string] }>();

const containerClass = computed(() => {
  if (props.attachment.isImage) {
    return "relative inline-flex rounded-md border border-stroke-default bg-surface-control transition-colors duration-100 ease-standard hover:border-stroke-strong";
  }
  if (props.unresolved) {
    return "inline-flex h-7 items-center rounded-md border border-stroke-warning/40 bg-surface-warning-subtle text-fg-warning";
  }
  if (props.attachment.kind === "node") {
    return "inline-flex h-7 items-center rounded-md bg-surface-accent-subtle text-fg-primary transition-colors duration-100 ease-standard hover:bg-surface-selected";
  }
  return "inline-flex h-7 items-center rounded-md bg-surface-control text-fg-primary transition-colors duration-100 ease-standard hover:bg-surface-control-hover";
});

function handleKeydown(event: KeyboardEvent) {
  if (event.key === "Backspace" || event.key === "Delete") {
    event.preventDefault();
    emit("remove", props.attachment.key);
  }
}
</script>

<template>
  <div
    class="group max-w-full shrink-0 overflow-hidden"
    :class="containerClass"
    role="group"
    :aria-label="`${$t(attachment.kind === 'node' ? 'spaces.conversation.attachments.canvasReference.shortLabel' : 'spaces.conversation.attachments.localFile.shortLabel')}: ${attachment.title}`"
  >
    <button
      type="button"
      class="flex min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-stroke-focus"
      :class="attachment.isImage ? undefined : 'h-full items-center pl-2 pr-1'"
      :title="attachment.title"
      :aria-label="
        unresolved
          ? attachment.title
          : $t('spaces.conversation.attachments.preview', { name: attachment.title })
      "
      :disabled="unresolved"
      @click="emit('preview', attachment.key)"
      @keydown="handleKeydown"
    >
      <SpaceConversationAttachmentFace
        :title="attachment.title"
        :image="attachment.isImage"
        :thumbnail="attachment.previewSource"
        :linked="attachment.kind === 'node'"
        :unresolved="unresolved"
      />
    </button>
    <button
      type="button"
      :class="
        attachment.isImage
          ? 'attachment-image-remove absolute top-1 right-1 flex size-5 items-center justify-center rounded-full bg-surface-overlay text-fg-secondary opacity-0 transition-[color,background-color,opacity] duration-100 group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-surface-inverse hover:text-fg-inverse focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-stroke-focus'
          : unresolved
            ? 'mr-1 flex size-5 shrink-0 items-center justify-center rounded-sm text-fg-warning opacity-80 transition-[color,background-color,opacity] duration-100 hover:bg-surface-warning-subtle-hover hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-stroke-focus'
            : 'mr-1 flex size-5 shrink-0 items-center justify-center rounded-sm text-fg-tertiary opacity-60 transition-[color,background-color,opacity] duration-100 group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-surface-control-pressed hover:text-fg-primary hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-stroke-focus'
      "
      :aria-label="$t('spaces.conversation.attachments.remove', { name: attachment.title })"
      @click="emit('remove', attachment.key)"
    >
      <X class="size-3" :stroke-width="1.75" />
    </button>
  </div>
</template>

<style scoped>
@media (hover: none) {
  .attachment-image-remove {
    opacity: 1;
  }
}
</style>
