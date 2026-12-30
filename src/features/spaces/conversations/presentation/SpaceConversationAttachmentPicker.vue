<script setup lang="ts">
import { Check, ChevronLeft, ChevronRight, FileUp, Link2, Paperclip, Plus } from "@lucide/vue";
import { search } from "fast-fuzzy";
import { computed, shallowRef, watch } from "vue";

import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiPopover from "../../../../shared/ui/UiPopover.vue";
import UiSearchInput from "../../../../shared/ui/UiSearchInput.vue";
import UiSeparator from "../../../../shared/ui/UiSeparator.vue";
import type { ConversationAttachmentCandidatePresentation } from "../conversation-attachment-presentation";

const props = defineProps<{
  candidates: readonly ConversationAttachmentCandidatePresentation[];
  pickingFiles: boolean;
}>();
const emit = defineEmits<{
  addAttachment: [nodeId: string];
  addSelection: [];
  chooseFiles: [];
}>();
const open = shallowRef(false);
const view = shallowRef<"sources" | "nodes">("sources");
const query = shallowRef("");
const selectedCount = computed(
  () => props.candidates.filter(({ selected, attached }) => selected && !attached).length,
);
const matching = computed(() => {
  const needle = query.value.trim();
  return needle
    ? search(needle, [...props.candidates], { keySelector: ({ title }) => title })
    : props.candidates;
});

watch(open, (value) => {
  if (!value) {
    view.value = "sources";
    query.value = "";
  }
});

function addSelected() {
  emit("addSelection");
  open.value = false;
}

function addOne(nodeId: string) {
  emit("addAttachment", nodeId);
  open.value = false;
}

function chooseFiles() {
  open.value = false;
  emit("chooseFiles");
}
</script>

<template>
  <UiPopover
    v-model:open="open"
    side="top"
    align="start"
    :class="
      view === 'sources' ? 'w-56 max-w-[calc(100vw-24px)] p-1.5' : 'w-64 max-w-[calc(100vw-24px)] p-1.5'
    "
  >
    <template #trigger>
      <UiIconButton
        :label="$t('spaces.conversation.attachments.add')"
        size="sm"
        :active="open"
        :tooltip="!open"
      >
        <Paperclip class="size-3.5" :stroke-width="1.6" />
      </UiIconButton>
    </template>
    <template v-if="view === 'sources'">
      <p class="px-2 pt-0.5 pb-1.5 text-caption-sm font-medium text-fg-tertiary">
        {{ $t("spaces.conversation.attachments.add") }}
      </p>
      <div class="space-y-1">
        <button
          type="button"
          class="flex w-full cursor-default items-start gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors duration-100 outline-none hover:bg-surface-control-hover focus-visible:bg-surface-control-hover"
          @click="view = 'nodes'"
        >
          <Link2 class="mt-0.5 size-4 shrink-0 text-fg-secondary" :stroke-width="1.6" />
          <span class="min-w-0 flex-1">
            <span class="block truncate text-caption font-medium text-fg-primary">{{
              $t("spaces.conversation.attachments.canvasReference.label")
            }}</span>
            <span class="mt-0.5 block truncate text-caption-sm text-fg-tertiary">{{
              $t("spaces.conversation.attachments.canvasReference.hint")
            }}</span>
          </span>
          <ChevronRight class="mt-0.5 size-3.5 shrink-0 text-fg-tertiary" :stroke-width="1.6" />
        </button>
        <button
          type="button"
          class="flex w-full cursor-default items-start gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors duration-100 outline-none hover:bg-surface-control-hover focus-visible:bg-surface-control-hover disabled:opacity-40"
          :disabled="pickingFiles"
          @click="chooseFiles"
        >
          <FileUp class="mt-0.5 size-4 shrink-0 text-fg-secondary" :stroke-width="1.6" />
          <span class="min-w-0 flex-1">
            <span class="block truncate text-caption font-medium text-fg-primary">{{
              $t("spaces.conversation.attachments.localFile.label")
            }}</span>
            <span class="mt-0.5 block truncate text-caption-sm text-fg-tertiary">{{
              $t("spaces.conversation.attachments.localFile.hint")
            }}</span>
          </span>
        </button>
      </div>
    </template>
    <template v-else>
      <div class="flex items-center gap-1 px-0.5 pb-1.5">
        <UiIconButton :label="$t('common.back')" size="sm" @click="view = 'sources'">
          <ChevronLeft class="size-3.5" :stroke-width="1.6" />
        </UiIconButton>
        <span class="truncate text-caption font-medium text-fg-primary">{{
          $t("spaces.conversation.attachments.canvasReference.label")
        }}</span>
      </div>
      <div class="px-0.5 pb-1.5">
        <UiSearchInput
          v-model="query"
          autofocus
          size="sm"
          :label="$t('spaces.conversation.attachments.search')"
          :placeholder="$t('spaces.conversation.attachments.search')"
        />
      </div>
      <button
        type="button"
        class="flex min-h-interaction w-full cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-left text-caption text-fg-primary transition-colors duration-100 outline-none hover:bg-surface-control-hover focus-visible:bg-surface-control-hover disabled:opacity-40"
        :disabled="selectedCount === 0"
        @click="addSelected"
      >
        <Plus class="size-3.5 shrink-0 text-fg-secondary" :stroke-width="1.6" />
        <span class="truncate">{{
          $t("spaces.conversation.attachments.addCurrentSelection", { count: selectedCount })
        }}</span>
      </button>
      <UiSeparator class="my-1" />
      <div class="max-h-60 space-y-0.5 overflow-y-auto">
        <button
          v-for="candidate in matching"
          :key="candidate.nodeId"
          type="button"
          class="flex min-h-interaction w-full cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-left text-caption text-fg-primary transition-colors duration-100 outline-none hover:bg-surface-control-hover focus-visible:bg-surface-control-hover disabled:opacity-40"
          :disabled="candidate.attached"
          @click="addOne(candidate.nodeId)"
        >
          <img
            v-if="candidate.previewSource"
            :src="candidate.previewSource"
            alt=""
            class="size-5 shrink-0 rounded-sm object-cover"
          />
          <Link2 v-else class="size-3.5 shrink-0 text-fg-tertiary" :stroke-width="1.6" />
          <span class="min-w-0 flex-1 truncate">{{ candidate.title }}</span>
          <Check v-if="candidate.attached" class="size-3.5 shrink-0 text-fg-primary" :stroke-width="2" />
        </button>
        <p v-if="matching.length === 0" class="px-2 py-4 text-center text-caption text-fg-tertiary">
          {{ $t("spaces.conversation.attachments.none") }}
        </p>
      </div>
    </template>
  </UiPopover>
</template>
