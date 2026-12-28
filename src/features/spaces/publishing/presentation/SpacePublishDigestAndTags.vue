<script setup lang="ts">
import { ChevronDown } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import SpacePublishTagInput from "./SpacePublishTagInput.vue";

const props = defineProps<{
  platformId: SocialPlatformId;
  supportsDigest: boolean;
  maxDigestChars: number;
  maxTags: number;
  digest: string;
  tags: readonly string[];
}>();

const emit = defineEmits<{
  updateDigest: [digest: string];
  addTag: [tag: string];
  removeTag: [tag: string];
}>();

const { t } = useI18n();
const extrasOpen = ref(false);
const digestLength = computed(() => props.digest.trim().length);
const hasFilledMeta = computed(() => digestLength.value > 0 || props.tags.length > 0);
const showExtras = computed(() => extrasOpen.value || hasFilledMeta.value);

watch(
  () => props.platformId,
  () => {
    extrasOpen.value = false;
  },
);
</script>

<template>
  <div class="space-y-3 border-t border-stroke-divider/50 pt-3">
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
        :stroke-width="1.7"
      />
    </button>

    <template v-if="showExtras">
      <div
        v-if="supportsDigest"
        class="space-y-1.5 rounded-lg border border-stroke-divider/60 bg-surface-muted/40 px-3.5 py-2.5 focus-within:border-stroke-focus/70"
      >
        <div class="flex items-center justify-between gap-2 text-caption-sm text-fg-tertiary">
          <span>{{ t("spaces.publishing.composer.digest") }}</span>
          <span
            v-if="maxDigestChars > 0"
            class="tabular-nums"
            :class="digestLength > maxDigestChars ? 'font-medium text-fg-warning' : ''"
          >
            {{ digestLength }}/{{ maxDigestChars }}
          </span>
        </div>
        <textarea
          :value="digest"
          rows="2"
          class="w-full resize-none bg-transparent text-caption leading-relaxed text-fg-primary placeholder:text-fg-tertiary focus:outline-none"
          :placeholder="t('spaces.publishing.composer.digestPlaceholder')"
          @input="emit('updateDigest', ($event.target as HTMLTextAreaElement).value)"
        />
      </div>

      <SpacePublishTagInput
        v-if="maxTags > 0"
        :platform-id="platformId"
        :tags="tags"
        :max-tags="maxTags"
        @add-tag="emit('addTag', $event)"
        @remove-tag="emit('removeTag', $event)"
      />
    </template>
  </div>
</template>
