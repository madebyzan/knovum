<script setup lang="ts">
import { Check } from "@lucide/vue";
import { ref, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import UiButton from "../../../../shared/ui/UiButton.vue";
import {
  ANNOTATION_HIGHLIGHT_SWATCHES,
  DEFAULT_COMMENT_COLOR,
} from "../../canvas/host/annotations/annotation-palette";

const props = defineProps<{ mode: "highlight" | "comment" }>();
const emit = defineEmits<{
  highlight: [color: string];
  comment: [body: string, color: string];
}>();

const { t } = useI18n();
const commentBody = ref("");
const commentColor = ref<string>(DEFAULT_COMMENT_COLOR);
const input = useTemplateRef<HTMLInputElement>("input");

watch(
  () => props.mode,
  (mode) => {
    if (mode === "comment") {
      commentBody.value = "";
      requestAnimationFrame(() => input.value?.focus());
    }
  },
  { immediate: true },
);

function submitComment() {
  const trimmed = commentBody.value.trim();
  if (!trimmed) return;
  emit("comment", trimmed, commentColor.value);
  commentBody.value = "";
}
</script>

<template>
  <div class="mt-1 border-t border-stroke-divider pt-1.5" @mousedown.stop>
    <div v-if="mode === 'highlight'" class="flex items-center justify-center gap-1.5 px-1.5 pb-0.5">
      <button
        v-for="hex in ANNOTATION_HIGHLIGHT_SWATCHES"
        :key="hex"
        type="button"
        :aria-label="t('spaces.inspector.reader.highlight')"
        class="size-4.5 rounded-full border border-black/15 transition-transform hover:scale-115"
        :style="{ backgroundColor: hex }"
        @click="emit('highlight', hex)"
      />
    </div>
    <form v-else class="flex min-w-56 flex-col gap-1.5 px-1 pb-0.5" @submit.prevent="submitComment">
      <div class="flex items-center gap-1">
        <input
          ref="input"
          v-model="commentBody"
          type="text"
          :placeholder="t('spaces.inspector.reader.typeHere')"
          class="h-7 min-w-0 flex-1 rounded-md border border-stroke-default bg-surface-raised px-2 text-caption text-fg-primary outline-none focus:border-stroke-focus"
          @keydown.stop
        />
        <UiButton type="submit" size="sm" variant="primary" :disabled="!commentBody.trim()">
          <Check class="size-3.5" />
        </UiButton>
      </div>
      <div class="flex items-center gap-1.5">
        <button
          v-for="hex in ANNOTATION_HIGHLIGHT_SWATCHES"
          :key="hex"
          type="button"
          :aria-label="`${t('spaces.inspector.reader.addComment')} ${hex}`"
          :aria-pressed="commentColor === hex"
          class="size-3.5 rounded-full border transition-transform hover:scale-110"
          :class="commentColor === hex ? 'border-fg-primary ring-2 ring-stroke-focus/50' : 'border-black/15'"
          :style="{ backgroundColor: hex }"
          @click="commentColor = hex"
        />
      </div>
    </form>
  </div>
</template>
