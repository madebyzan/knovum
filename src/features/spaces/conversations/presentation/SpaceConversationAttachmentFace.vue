<script setup lang="ts">
import { File, FileImage, Link2 } from "@lucide/vue";
import { computed } from "vue";

import { attachmentFileType } from "../conversation-attachment-presentation";

// What an attachment looks like wherever the conversation shows one — waiting in the composer,
// sent with a message, or added by a reply. An image is its picture; anything else is a compact
// chip that names it whole enough to recognise, with its file type beside the name.
const props = defineProps<{
  title: string;
  image: boolean;
  thumbnail?: string | null;
  /** A canvas node rather than an uploaded file. */
  linked: boolean;
  /** Reserves room for the remove button the composer overlays on the chip. */
  removable?: boolean;
}>();
const fileType = computed(() => attachmentFileType(props.title));
</script>

<template>
  <span v-if="image" class="relative flex size-14 items-center justify-center bg-surface-muted">
    <img v-if="thumbnail" :src="thumbnail" alt="" class="size-full object-cover" />
    <FileImage v-else class="size-4.5 text-fg-tertiary" :stroke-width="1.5" />
    <span
      v-if="linked"
      class="absolute bottom-1 left-1 rounded-sm bg-surface-overlay/90 p-0.5 text-fg-accent"
    >
      <Link2 class="size-2.5" :stroke-width="1.75" />
    </span>
  </span>
  <span
    v-else
    class="flex h-8 max-w-56 min-w-0 items-center gap-1.5 pl-2.5"
    :class="removable ? 'pr-8' : 'pr-2.5'"
  >
    <img v-if="thumbnail" :src="thumbnail" alt="" class="size-4 shrink-0 rounded-sm object-cover" />
    <Link2 v-else-if="linked" class="size-3.5 shrink-0 text-fg-accent" :stroke-width="1.6" />
    <File v-else class="size-3.5 shrink-0 text-fg-secondary" :stroke-width="1.6" />
    <span class="min-w-0 truncate text-caption font-medium text-fg-primary">{{ title }}</span>
    <span v-if="fileType" class="shrink-0 text-caption-sm text-fg-tertiary">{{ fileType }}</span>
  </span>
</template>
