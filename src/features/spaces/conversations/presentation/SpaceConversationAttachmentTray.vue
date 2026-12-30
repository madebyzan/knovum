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
    class="flex max-h-32 min-w-0 flex-wrap items-center gap-1.5 overflow-y-auto overscroll-contain border-b border-stroke-divider px-2.5 py-2"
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
      class="flex h-7 max-w-52 min-w-0 items-center gap-1.5 rounded-md border border-stroke-divider bg-transparent px-2 text-caption text-fg-tertiary transition-colors duration-100 ease-standard hover:border-stroke-default hover:bg-surface-control hover:text-fg-primary active:bg-surface-control-pressed focus-visible:outline-2 focus-visible:outline-stroke-focus"
      :title="
        selectedCount === 1
          ? $t('spaces.conversation.attachments.addSelectedOne', { title: selectedCandidates![0]!.title })
          : undefined
      "
      @click="emit('addSelection')"
    >
      <Plus class="size-3.5 shrink-0" :stroke-width="1.6" />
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
