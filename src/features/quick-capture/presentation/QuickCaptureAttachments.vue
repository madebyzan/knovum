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
    class="mt-2 max-h-32 space-y-1.5 overflow-y-auto"
  >
    <div
      v-if="image"
      class="flex items-center gap-2.5 rounded-md bg-surface-muted p-1.5"
    >
      <img :src="image.base64Data" alt="" class="size-9 rounded-md object-cover" />
      <div class="min-w-0 flex-1">
        <div class="truncate text-caption font-medium text-fg-primary">
          {{ image.fileName }}
        </div>
        <div v-if="image.width" class="text-caption-sm text-fg-tertiary">
          {{ image.width }}×{{ image.height }}
        </div>
      </div>
      <button
        type="button"
        class="rounded-md p-1 text-fg-tertiary transition-colors duration-150 ease-standard hover:bg-surface-control-hover hover:text-fg-primary"
        @click="emit('removeImage')"
      >
        <X :stroke-width="1.75" class="size-3.5" />
      </button>
    </div>

    <div v-if="files.length > 0" class="flex flex-wrap gap-1.5">
      <span
        v-for="file in files"
        :key="file.filePath"
        class="inline-flex max-w-full items-center gap-1.5 rounded-md bg-surface-muted px-2 py-0.5 text-caption text-fg-secondary"
      >
        <FileText :stroke-width="1.65" class="size-3 shrink-0 text-fg-tertiary" />
        <span class="truncate">{{ file.fileName }}</span>
        <button
          type="button"
          class="text-fg-tertiary transition-colors hover:text-fg-primary"
          @click="emit('removeFile', file.filePath)"
        >
          <X :stroke-width="1.75" class="size-3" />
        </button>
      </span>
    </div>

    <div v-if="tags.length > 0" class="flex flex-wrap gap-1.5">
      <span
        v-for="tag in tags"
        :key="tag"
        class="inline-flex items-center gap-0.5 rounded-full bg-surface-accent-subtle px-2 py-0.5 text-caption-sm font-medium text-fg-accent"
      >
        <Hash :stroke-width="1.75" class="size-2.5 opacity-80" />
        {{ tag }}
      </span>
    </div>
  </div>
</template>
