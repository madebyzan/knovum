<script setup lang="ts">
import { File, FileImage, Link2, TriangleAlert } from "@lucide/vue";
import { computed } from "vue";

import { attachmentFileType } from "../conversation-attachment-presentation";

// What an attachment looks like wherever the conversation shows one — waiting in the composer,
// sent with a message, or added by a reply. An image is its picture; anything else is a compact
// desktop token that names it whole enough to recognise, with its file type beside the name.
const props = defineProps<{
  title: string;
  image: boolean;
  thumbnail?: string | null;
  /** A canvas node rather than an uploaded file. */
  linked: boolean;
  /** A file reference that could not be re-acquired and blocks sending. */
  unresolved?: boolean;
}>();
const fileType = computed(() => attachmentFileType(props.title));
</script>

<template>
  <span v-if="image" class="relative flex size-12 items-center justify-center bg-surface-muted">
    <img v-if="thumbnail" :src="thumbnail" alt="" class="size-full object-cover" />
    <FileImage v-else class="size-4 text-fg-tertiary" :stroke-width="1.5" />
    <span
      v-if="linked"
      class="absolute bottom-1 left-1 rounded-sm bg-surface-overlay p-0.5 text-fg-secondary"
    >
      <Link2 class="size-2.5" :stroke-width="1.75" />
    </span>
  </span>
  <span v-else class="flex max-w-52 min-w-0 items-center gap-1.5">
    <img
      v-if="thumbnail"
      :src="thumbnail"
      alt=""
      class="size-3.5 shrink-0 rounded-sm object-cover"
    />
    <TriangleAlert
      v-else-if="unresolved"
      class="size-3.5 shrink-0 text-fg-warning"
      :stroke-width="1.6"
    />
    <Link2 v-else-if="linked" class="size-3.5 shrink-0 text-fg-secondary" :stroke-width="1.6" />
    <File v-else class="size-3.5 shrink-0 text-fg-secondary" :stroke-width="1.6" />
    <span
      class="min-w-0 truncate text-caption font-medium"
      :class="unresolved ? 'text-fg-warning' : 'text-fg-primary'"
      >{{ title }}</span
    >
    <span
      v-if="fileType"
      class="shrink-0 font-mono text-caption-sm uppercase"
      :class="unresolved ? 'text-fg-warning/80' : 'text-fg-tertiary'"
      >{{ fileType }}</span
    >
  </span>
</template>
