<script setup lang="ts">
import { Square } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { SpeechProjectOverview } from "../../../../../shared/contracts/generated/spaces/SpeechProjectOverview";
import UiButton from "../../../../../shared/ui/UiButton.vue";
import UiSpinner from "../../../../../shared/ui/UiSpinner.vue";

const props = defineProps<{
  canGenerate: boolean;
  projectType: SpeechProjectOverview["projectType"];
  isPreviewing: boolean;
  isGenerating: boolean;
  isSubmitting: boolean;
  isSaving: boolean;
  isCancelling: boolean;
  isPreviewListening: boolean;
}>();
const emit = defineEmits<{ generate: []; cancel: []; stopListening: [] }>();
const { t } = useI18n();
const generationLabelKey = computed(() => {
  switch (props.projectType) {
    case "short_dubbing":
      return "spaces.speech.project.actions.shortDubbing";
    case "audiobook":
      return "spaces.speech.project.actions.audiobook";
    case "video_dubbing":
      return "spaces.speech.project.actions.videoDubbing";
    default:
      throw new Error(`Unsupported speech project type: ${props.projectType}`);
  }
});
</script>

<template>
  <footer class="flex shrink-0 flex-wrap items-center gap-2 border-t border-stroke-divider px-3 py-2">
    <UiButton v-if="isPreviewListening" size="sm" variant="ghost" @click="emit('stopListening')">
      <Square class="size-3.5" />{{ t("spaces.speech.preview.stop") }}
    </UiButton>
    <div class="ml-auto flex items-center gap-2">
      <UiButton
        v-if="isPreviewing"
        size="sm"
        :disabled="isCancelling"
        data-testid="speech-cancel"
        @click="emit('cancel')"
      >
        <UiSpinner v-if="isCancelling" size="sm" tone="current" decorative />
        <Square v-else class="size-3.5" />{{ t("common.cancel") }}
      </UiButton>
      <UiButton
        v-else
        data-testid="speech-generate"
        size="sm"
        variant="primary"
        :loading="isSaving || isSubmitting"
        :disabled="!canGenerate || isGenerating"
        @click="emit('generate')"
      >
        {{
          t(
            isSaving
              ? "spaces.speech.project.saving"
              : isSubmitting
                ? "spaces.speech.project.starting"
                : generationLabelKey,
          )
        }}
      </UiButton>
    </div>
  </footer>
</template>
