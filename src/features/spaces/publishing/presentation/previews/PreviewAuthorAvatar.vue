<script setup lang="ts">
import { shallowRef, watch } from "vue";

import { usePreviewAuthor } from "./use-preview-author";

withDefaults(
  defineProps<{
    sizeClass?: string;
    roundedClass?: string;
    fallbackClass?: string;
    fallbackStyle?: Record<string, string> | undefined;
    textClass?: string;
  }>(),
  {
    sizeClass: "size-9",
    roundedClass: "rounded-full",
    fallbackClass: "bg-surface-inverse text-fg-inverse",
    fallbackStyle: undefined,
    textClass: "text-caption font-semibold",
  },
);

const author = usePreviewAuthor();
const imageFailed = shallowRef(false);

watch(
  () => author.avatarUrl.value,
  () => (imageFailed.value = false),
);
</script>

<template>
  <div
    class="grid shrink-0 place-items-center overflow-hidden select-none"
    :class="[
      sizeClass,
      roundedClass,
      author.avatarUrl.value && !imageFailed ? 'bg-surface-muted' : [fallbackClass, textClass],
    ]"
    :style="author.avatarUrl.value && !imageFailed ? undefined : fallbackStyle"
  >
    <img
      v-if="author.avatarUrl.value && !imageFailed"
      :src="author.avatarUrl.value"
      :alt="author.name.value"
      referrerpolicy="no-referrer"
      class="size-full object-cover"
      @error="imageFailed = true"
    />
    <span v-else>{{ author.initial.value }}</span>
  </div>
</template>
