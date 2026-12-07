<script setup lang="ts">
import type { ConversationMessageAttachment } from "../../../../shared/contracts/generated/spaces/ConversationMessageAttachment";
import SpaceConversationSentAttachment from "./SpaceConversationSentAttachment.vue";

defineProps<{ attachments: readonly ConversationMessageAttachment[] }>();
</script>

<template>
  <div class="flex max-w-full flex-wrap justify-end gap-2">
    <SpaceConversationSentAttachment
      v-for="(attachment, index) in attachments"
      :key="index"
      :attachment="attachment"
    />
  </div>
</template>
