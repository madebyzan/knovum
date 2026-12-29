<script setup lang="ts">
import { Hash, Tag, X } from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import CopyButton from "../../../../foundation/desktop/CopyButton.vue";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";

const props = defineProps<{
  platformId: SocialPlatformId;
  tags: readonly string[];
  maxTags: number;
}>();

const emit = defineEmits<{
  addTag: [tag: string];
  removeTag: [tag: string];
}>();

const { t } = useI18n();
const tagInput = ref("");

const usesHashPrefix = computed(
  () =>
    props.platformId === "xiaohongshu" ||
    props.platformId === "instagram" ||
    props.platformId === "douyin" ||
    props.platformId === "wechat_channels" ||
    props.platformId === "x" ||
    props.platformId === "linkedin" ||
    props.platformId === "youtube" ||
    props.platformId === "wechat_official",
);

const youtubeTotalChars = computed(() => (props.platformId === "youtube" ? props.tags.join(",").length : 0));
const formattedTags = computed(() =>
  usesHashPrefix.value ? props.tags.map((tag) => `#${tag}`).join(" ") : props.tags.join(", "),
);

function commitTag() {
  const cleaned = tagInput.value.trim().replace(/^#+/u, "");
  if (!cleaned) return;
  emit("addTag", cleaned);
  tagInput.value = "";
}

function handleTagKeydown(event: KeyboardEvent) {
  if (event.isComposing) return;
  if (event.key === "Enter" || event.key === ",") {
    event.preventDefault();
    commitTag();
    return;
  }
  if (event.key === "Backspace" && !tagInput.value && props.tags.length > 0) {
    const last = props.tags[props.tags.length - 1];
    if (last) emit("removeTag", last);
  }
}
</script>

<template>
  <div class="group/tags flex min-h-7 flex-wrap items-center gap-1.5 py-0.5">
    <Hash v-if="usesHashPrefix" class="size-3.5 shrink-0 text-fg-tertiary" :stroke-width="1.6" />
    <Tag v-else class="size-3.5 shrink-0 text-fg-tertiary" :stroke-width="1.6" />

    <TransitionGroup name="tag-chip" tag="div" class="contents">
      <span
        v-for="tag in tags"
        :key="tag"
        class="inline-flex h-6 items-center gap-1 rounded-md bg-surface-control px-2 text-caption text-fg-primary"
      >
        <span>{{ usesHashPrefix ? `#${tag}` : tag }}</span>
        <button
          type="button"
          class="text-fg-tertiary transition-colors hover:text-fg-primary"
          :aria-label="t('common.remove')"
          @click="emit('removeTag', tag)"
        >
          <X class="size-3" :stroke-width="1.65" />
        </button>
      </span>
    </TransitionGroup>

    <input
      v-model="tagInput"
      type="text"
      class="min-w-32 flex-1 bg-transparent text-caption text-fg-primary placeholder:text-fg-tertiary focus:outline-none"
      :placeholder="t('spaces.publishing.composer.tagsPlaceholder')"
      @keydown="handleTagKeydown"
      @blur="commitTag"
    />

    <div class="flex shrink-0 items-center gap-2 text-caption-sm tabular-nums">
      <span
        v-if="platformId === 'youtube' && tags.length > 0"
        :class="youtubeTotalChars > 500 ? 'font-medium text-fg-danger' : 'text-fg-tertiary'"
      >
        {{ youtubeTotalChars }}/500
      </span>
      <span :class="tags.length > maxTags ? 'font-medium text-fg-warning' : 'text-fg-tertiary'">
        {{ tags.length }}/{{ maxTags }}
      </span>
      <CopyButton
        v-if="tags.length > 0"
        :text="formattedTags"
        class="invisible size-6 text-fg-tertiary group-focus-within/tags:visible group-hover/tags:visible hover:text-fg-primary"
      />
    </div>
  </div>
</template>

<style scoped>
.tag-chip-enter-active,
.tag-chip-leave-active {
  transition:
    opacity 120ms var(--ease-standard),
    transform 120ms var(--ease-standard);
}
.tag-chip-enter-from,
.tag-chip-leave-to {
  opacity: 0;
  transform: scale(0.92);
}
</style>
