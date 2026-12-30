<script setup lang="ts">
import { Plus } from "@lucide/vue";
import { computed } from "vue";

import type {
  ConversationAttachmentCandidatePresentation,
  ConversationAttachmentPresentation,
} from "../conversation-attachment-presentation";
import SpaceConversationAttachment from "./SpaceConversationAttachment.vue";

const props = defineProps<{
  attachments: readonly ConversationAttachmentPresentation[];
  unresolvedFileNames: readonly string[];
  selectedCandidates?: readonly ConversationAttachmentCandidatePresentation[] | undefined;
  showSelectionHint?: boolean | undefined;
}>();
const emit = defineEmits<{
  discardReference: [name: string];
  remove: [key: string];
  preview: [key: string];
  addSelection: [];
}>();
const unresolvedAttachments = computed<ConversationAttachmentPresentation[]>(() =>
  props.unresolvedFileNames.map((name) => ({
    key: `unresolved:${name}`,
    kind: "file",
    title: name,
    isImage: false,
    previewSource: "",
  })),
);
const selectedCount = computed(() => props.selectedCandidates?.length ?? 0);
const showSuggestion = computed(() => props.showSelectionHint && selectedCount.value > 0);
</script>

<template>
  <div
    v-if="attachments.length || unresolvedAttachments.length || showSuggestion"
    class="flex max-h-32 min-w-0 flex-wrap items-start gap-1.5 overflow-y-auto px-3 pt-3 pb-0.5"
    role="group"
    :aria-label="$t('spaces.conversation.attachments.attached')"
  >
    <SpaceConversationAttachment
      v-for="attachment in attachments"
      :key="attachment.key"
      :attachment="attachment"
      @remove="emit('remove', $event)"
      @preview="emit('preview', $event)"
    />
    <SpaceConversationAttachment
      v-for="attachment in unresolvedAttachments"
      :key="attachment.key"
      :attachment="attachment"
      unresolved
      @remove="emit('discardReference', attachment.title)"
    />
    <button
      v-if="showSuggestion"
      type="button"
      class="flex h-8 max-w-56 min-w-0 items-center gap-1.5 rounded-lg border border-dashed border-stroke-strong px-2.5 text-caption text-fg-secondary transition-colors duration-100 hover:border-stroke-default-hover hover:bg-surface-control-hover hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus"
      :title="
        selectedCount === 1
          ? $t('spaces.conversation.attachments.addSelectedOne', { title: selectedCandidates![0]!.title })
          : undefined
      "
      @click="emit('addSelection')"
    >
      <Plus class="size-3.5 shrink-0 text-fg-tertiary" :stroke-width="1.75" />
      <span class="min-w-0 truncate">
        {{
          selectedCount === 1
            ? selectedCandidates![0]!.title
            : $t("spaces.conversation.attachments.addCurrentSelection", { count: selectedCount })
        }}
      </span>
    </button>
  </div>
</template>
