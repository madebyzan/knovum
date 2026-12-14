<script setup lang="ts">
import { AlertTriangle } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { TranslateNodePreviewResponse } from "../../../../shared/contracts/generated/spaces/TranslateNodePreviewResponse";
import {
  LABEL_KEY_BY_TRANSLATION_TARGET,
  TRANSLATION_TARGETS,
  type TranslationTarget,
} from "../../ai/translation";

const props = defineProps<{
  preview: TranslateNodePreviewResponse;
  targetLanguage: TranslationTarget;
}>();

const { t } = useI18n();

function formatLanguage(code: string | null | undefined): string | undefined {
  if (!code) return undefined;
  if ((TRANSLATION_TARGETS as readonly string[]).includes(code)) {
    return t(LABEL_KEY_BY_TRANSLATION_TARGET[code as TranslationTarget]);
  }
  return code;
}

const pairLabel = computed(() => {
  const source = formatLanguage(props.preview.detectedSourceLanguage);
  const target = formatLanguage(props.targetLanguage) ?? props.targetLanguage;
  return source ? `${source} → ${target}` : target;
});
</script>

<template>
  <div class="space-y-2.5">
    <div class="space-y-1.5">
      <div class="flex items-center justify-between gap-2">
        <span class="text-caption font-medium text-fg-primary">
          {{ t("spaces.translation.replace.previewTitle") }}
        </span>
        <span class="rounded-full bg-surface-control px-2 py-0.5 text-caption-sm text-fg-secondary">
          {{ pairLabel }}
        </span>
      </div>
      <div
        class="max-h-52 space-y-1.5 overflow-y-auto rounded-lg border border-stroke-default bg-surface-muted/60 p-2.5 text-caption leading-relaxed text-fg-primary"
      >
        <p class="font-medium">{{ preview.translatedTitle }}</p>
        <p class="whitespace-pre-wrap text-fg-secondary">{{ preview.translatedMarkdown }}</p>
      </div>
    </div>

    <div
      v-if="preview.warnings.length"
      class="space-y-1 rounded-lg border border-stroke-warning/40 bg-surface-warning-subtle px-2.5 py-2 text-caption-sm text-fg-secondary"
    >
      <p v-for="(warning, idx) in preview.warnings" :key="idx" class="flex items-start gap-1.5">
        <AlertTriangle class="mt-0.5 size-3 shrink-0 text-fg-warning" />
        <span>{{ warning }}</span>
      </p>
    </div>

    <p class="text-caption-sm text-fg-tertiary">{{ t("spaces.translation.replace.confirmHint") }}</p>
  </div>
</template>
