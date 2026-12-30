<script setup lang="ts">
import { ChevronDown } from "@lucide/vue";
import { useResizeObserver } from "@vueuse/core";
import { computed, nextTick, onMounted, ref, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import CopyButton from "../../../../foundation/desktop/CopyButton.vue";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import SpacePublishTagInput from "./SpacePublishTagInput.vue";

const props = defineProps<{
  platformId: SocialPlatformId;
  supportsDigest: boolean;
  maxDigestChars: number;
  maxTags: number;
  digest: string;
  tags: readonly string[];
  disabled?: boolean;
}>();

const emit = defineEmits<{
  updateDigest: [digest: string];
  addTag: [tag: string];
  removeTag: [tag: string];
}>();

const { t } = useI18n();
const extrasOpen = ref(false);
const digestTextareaRef = useTemplateRef<HTMLTextAreaElement>("digestTextareaRef");
const digestLength = computed(() => props.digest.trim().length);
const hasFilledMeta = computed(() => digestLength.value > 0 || props.tags.length > 0);
const showExtras = computed(() => extrasOpen.value || hasFilledMeta.value);

function syncDigestHeight() {
  const el = digestTextareaRef.value;
  if (!el) return;
  el.style.height = "0px";
  el.style.height = `${Math.max(40, el.scrollHeight)}px`;
}

useResizeObserver(() => digestTextareaRef.value?.parentElement, syncDigestHeight);
onMounted(() => void nextTick(syncDigestHeight));

watch(
  () => props.platformId,
  () => {
    extrasOpen.value = false;
  },
);
watch([() => props.digest, showExtras], () => void nextTick(syncDigestHeight), { immediate: true });
</script>

<template>
  <div class="space-y-2.5">
    <button
      v-if="!hasFilledMeta"
      type="button"
      class="inline-flex items-center gap-1.5 text-caption text-fg-tertiary transition-colors duration-120 hover:text-fg-primary"
      @click="extrasOpen = !extrasOpen"
    >
      <span>{{ t("spaces.publishing.composer.digestAndTags") }}</span>
      <ChevronDown
        class="size-3.5 transition-transform duration-150"
        :class="showExtras ? 'rotate-180' : ''"
        :stroke-width="1.6"
      />
    </button>

    <template v-if="showExtras">
      <div
        v-if="supportsDigest"
        class="group/digest space-y-1 rounded-lg border border-stroke-divider/70 bg-surface-muted/40 px-3 py-2 transition-colors duration-120 focus-within:border-stroke-focus/70"
      >
        <div class="flex items-center justify-between gap-2 text-caption-sm text-fg-tertiary">
          <span>{{ t("spaces.publishing.composer.digest") }}</span>
          <div class="flex items-center gap-1.5">
            <span
              v-if="maxDigestChars > 0"
              class="tabular-nums"
              :class="digestLength > maxDigestChars ? 'font-medium text-fg-warning' : ''"
            >
              {{ digestLength }}/{{ maxDigestChars }}
            </span>
            <CopyButton
              v-if="digestLength > 0"
              :text="digest"
              class="invisible size-6 text-fg-tertiary group-focus-within/digest:visible group-hover/digest:visible hover:text-fg-primary"
            />
          </div>
        </div>
        <textarea
          ref="digestTextareaRef"
          :value="digest"
          :readonly="disabled"
          rows="1"
          class="w-full resize-none overflow-hidden bg-transparent text-caption leading-relaxed text-fg-primary placeholder:text-fg-tertiary focus:outline-none"
          :placeholder="t('spaces.publishing.composer.digestPlaceholder')"
          @input="emit('updateDigest', ($event.target as HTMLTextAreaElement).value)"
        />
      </div>

      <SpacePublishTagInput
        v-if="maxTags > 0"
        :class="disabled && 'pointer-events-none opacity-60'"
        :inert="disabled"
        :platform-id="platformId"
        :tags="tags"
        :max-tags="maxTags"
        @add-tag="emit('addTag', $event)"
        @remove-tag="emit('removeTag', $event)"
      />
    </template>
  </div>
</template>
