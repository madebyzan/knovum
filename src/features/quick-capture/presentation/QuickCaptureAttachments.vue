<script setup lang="ts">
import { FileText, Hash, X } from "@lucide/vue";

import type { AttachedFileDraft, AttachedImageDraft } from "../quick-capture-classifier";

defineProps<{
  image: AttachedImageDraft | undefined;
  files: readonly AttachedFileDraft[];
  tags: readonly string[];
}>();

const emit = defineEmits<{
  removeImage: [];
  removeFile: [filePath: string];
}>();
</script>

<template>
  <div
    v-if="image || files.length > 0 || tags.length > 0"
    class="mt-2 max-h-36 space-y-2 overflow-y-auto"
  >
    <div
      v-if="image"
      class="flex items-center gap-2.5 rounded-lg border border-stroke-default bg-surface-muted p-2"
    >
      <img :src="image.base64Data" alt="" class="size-11 rounded object-cover" />
      <div class="min-w-0 flex-1">
        <div class="truncate text-caption font-medium text-fg-primary">
          {{ image.fileName }}
        </div>
        <div v-if="image.width" class="text-[11px] text-fg-tertiary">
          {{ image.width }}×{{ image.height }}
        </div>
      </div>
      <button
        type="button"
        class="rounded p-1 text-fg-tertiary hover:bg-surface-control-hover hover:text-fg-primary"
        @click="emit('removeImage')"
      >
        <X class="size-3.5" />
      </button>
    </div>

    <div v-if="files.length > 0" class="flex flex-wrap gap-1.5">
      <span
        v-for="file in files"
        :key="file.filePath"
        class="inline-flex max-w-full items-center gap-1.5 rounded-md border border-stroke-default bg-surface-muted px-2 py-1 text-caption text-fg-secondary"
      >
        <FileText class="size-3 shrink-0 text-fg-tertiary" />
        <span class="truncate">{{ file.fileName }}</span>
        <button
          type="button"
          class="text-fg-tertiary hover:text-fg-primary"
          @click="emit('removeFile', file.filePath)"
        >
          <X class="size-3" />
        </button>
      </span>
    </div>

    <div v-if="tags.length > 0" class="flex flex-wrap gap-1.5">
      <span
        v-for="tag in tags"
        :key="tag"
        class="inline-flex items-center gap-0.5 rounded-md bg-surface-muted px-1.5 py-0.5 text-[11px] font-medium text-fg-secondary"
      >
        <Hash class="size-2.5 text-fg-tertiary" />
        {{ tag }}
      </span>
    </div>
  </div>
</template>
