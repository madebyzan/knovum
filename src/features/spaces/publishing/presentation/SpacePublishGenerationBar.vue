<script setup lang="ts">
import { ChevronDown, LoaderCircle, Square } from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import type { SocialPostLength } from "../../../../shared/contracts/generated/ai/SocialPostLength";
import type { SocialPostTone } from "../../../../shared/contracts/generated/ai/SocialPostTone";
import type { TaskTarget } from "../../../../shared/contracts/generated/ai/TaskTarget";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiInput from "../../../../shared/ui/UiInput.vue";
import UiKnovumAiIcon from "../../../../shared/ui/UiKnovumAiIcon.vue";
import UiPopover from "../../../../shared/ui/UiPopover.vue";
import UiSelect, { type SelectOption } from "../../../../shared/ui/UiSelect.vue";
import UiSwitch from "../../../../shared/ui/UiSwitch.vue";
import UiTooltip from "../../../../shared/ui/UiTooltip.vue";
import AiExecutionTargetField from "../../ai/presentation/AiExecutionTargetField.vue";
import type { PublishGenerationPhase } from "../draft-state";

const props = defineProps<{
  generating: boolean;
  generationPhase: PublishGenerationPhase;
  selectedCount: number;
  lastError: string | null;
}>();

const tone = defineModel<SocialPostTone>("tone", { required: true });
const length = defineModel<SocialPostLength>("length", { required: true });
const audience = defineModel<string>("audience", { required: true });
const targetLanguage = defineModel<string>("targetLanguage", { required: true });
const includeCitations = defineModel<boolean>("includeCitations", { required: true });
const customInstruction = defineModel<string>("customInstruction", { required: true });
const aiTarget = defineModel<TaskTarget | undefined>("aiTarget");

const emit = defineEmits<{
  generateCurrent: [];
  generateAll: [];
  cancel: [];
}>();

const { t } = useI18n();
const styleOpen = ref(false);

const toneOptions = computed<SelectOption<SocialPostTone>[]>(() => [
  { value: "insightful", label: t("spaces.publishing.ai.tones.insightful") },
  { value: "conversational", label: t("spaces.publishing.ai.tones.conversational") },
  { value: "analytical", label: t("spaces.publishing.ai.tones.analytical") },
  { value: "storytelling", label: t("spaces.publishing.ai.tones.storytelling") },
  { value: "technical", label: t("spaces.publishing.ai.tones.technical") },
]);

const lengthOptions = computed<SelectOption<SocialPostLength>[]>(() => [
  { value: "concise", label: t("spaces.publishing.ai.lengths.concise") },
  { value: "standard", label: t("spaces.publishing.ai.lengths.standard") },
  { value: "deep", label: t("spaces.publishing.ai.lengths.deep") },
]);

const languageOptions: SelectOption<string>[] = [
  { value: "zh-CN", label: "简体中文" },
  { value: "zh-TW", label: "繁體中文" },
  { value: "en", label: "English" },
  { value: "ja", label: "日本語" },
  { value: "ko", label: "한국어" },
  { value: "fr", label: "Français" },
  { value: "de", label: "Deutsch" },
  { value: "es", label: "Español" },
  { value: "pt-BR", label: "Português (Brasil)" },
  { value: "it", label: "Italiano" },
  { value: "ru", label: "Русский" },
];

const phaseLabel = computed(() =>
  props.generationPhase === "streaming"
    ? t("spaces.publishing.ai.writing")
    : t("spaces.publishing.ai.thinking"),
);

function triggerGenerateAll() {
  styleOpen.value = false;
  emit("generateAll");
}
</script>

<template>
  <div class="inline-flex shrink-0 items-center gap-1.5">
    <AiExecutionTargetField
      v-model="aiTarget"
      purpose="writing"
      compact
      ghost
      :disabled="generating"
      class="max-w-38 shrink-0"
    />

    <div
      v-if="generating"
      class="inline-flex h-7 shrink-0 items-center overflow-hidden rounded-md border border-stroke-default bg-surface-muted"
    >
      <div
        role="status"
        aria-live="polite"
        class="inline-flex items-center gap-1.5 px-2.5 text-caption-sm font-medium text-fg-secondary"
      >
        <LoaderCircle class="size-3.5 shrink-0 animate-spin text-fg-primary" :stroke-width="1.75" />
        <Transition name="phase-swap" mode="out-in">
          <span :key="generationPhase" class="whitespace-nowrap">{{ phaseLabel }}</span>
        </Transition>
      </div>
      <span aria-hidden="true" class="h-3.5 w-px bg-stroke-divider" />
      <button
        type="button"
        class="inline-flex h-full items-center gap-1 px-2 text-caption-sm font-medium text-fg-secondary transition-colors duration-100 hover:bg-surface-danger-subtle hover:text-fg-danger"
        :aria-label="t('common.cancel')"
        @click="emit('cancel')"
      >
        <Square class="size-2.5 fill-current" :stroke-width="1.75" />
        <span>{{ t("common.cancel") }}</span>
      </button>
    </div>

    <div
      v-else
      class="inline-flex shrink-0 items-center overflow-hidden rounded-md border border-stroke-divider bg-surface-raised shadow-xs"
    >
      <button
        type="button"
        class="inline-flex h-7 shrink-0 items-center gap-1.5 px-2.5 text-caption-sm font-medium whitespace-nowrap text-fg-primary transition-colors duration-120 hover:bg-surface-control-hover"
        @click="emit('generateCurrent')"
      >
        <UiKnovumAiIcon class="size-3.5 shrink-0 text-fg-accent" />
        <span>{{ t("spaces.publishing.ai.generateCurrent") }}</span>
      </button>

      <UiPopover v-model:open="styleOpen" align="end" class="w-80 space-y-3 p-3.5">
        <template #trigger>
          <UiTooltip :text="t('spaces.publishing.ai.tone')" side="top" :disabled="styleOpen">
            <button
              type="button"
              class="grid h-7 w-6 place-items-center border-l border-stroke-divider text-fg-tertiary transition-colors duration-120 hover:bg-surface-control-hover hover:text-fg-primary"
              :aria-label="t('spaces.publishing.ai.tone')"
            >
              <ChevronDown class="size-3" :stroke-width="1.75" />
            </button>
          </UiTooltip>
        </template>

        <div class="grid grid-cols-2 gap-2">
          <div>
            <p class="mb-1 text-caption-sm text-fg-secondary">{{ t("spaces.publishing.ai.tone") }}</p>
            <UiSelect
              v-model="tone"
              size="sm"
              :label="t('spaces.publishing.ai.tone')"
              :options="toneOptions"
            />
          </div>
          <div>
            <p class="mb-1 text-caption-sm text-fg-secondary">{{ t("spaces.publishing.ai.length") }}</p>
            <UiSelect
              v-model="length"
              size="sm"
              :label="t('spaces.publishing.ai.length')"
              :options="lengthOptions"
            />
          </div>
        </div>

        <div>
          <p class="mb-1 text-caption-sm text-fg-secondary">{{ t("spaces.publishing.ai.language") }}</p>
          <UiSelect
            v-model="targetLanguage"
            size="sm"
            :label="t('spaces.publishing.ai.language')"
            :options="languageOptions"
          />
        </div>

        <UiInput
          v-model="audience"
          size="sm"
          class="bg-surface-canvas"
          :placeholder="t('spaces.publishing.ai.audiencePlaceholder')"
        />

        <UiInput
          v-model="customInstruction"
          size="sm"
          class="bg-surface-canvas"
          :placeholder="t('spaces.publishing.ai.instructionPlaceholder')"
        />

        <div class="flex items-center justify-between pt-0.5">
          <span class="text-caption text-fg-secondary">{{ t("spaces.publishing.ai.includeCitations") }}</span>
          <UiSwitch v-model="includeCitations" :label="t('spaces.publishing.ai.includeCitations')" />
        </div>

        <div v-if="selectedCount > 1" class="border-t border-stroke-divider pt-2.5">
          <UiButton size="sm" variant="secondary" class="w-full" @click="triggerGenerateAll">
            <UiKnovumAiIcon class="size-3.5 text-fg-accent" />
            <span>{{ t("spaces.publishing.ai.generateAll", { count: selectedCount }) }}</span>
          </UiButton>
        </div>

        <p v-if="lastError" class="text-caption-sm text-fg-danger">{{ lastError }}</p>
      </UiPopover>
    </div>
  </div>
</template>

<style scoped>
.phase-swap-enter-active,
.phase-swap-leave-active {
  transition: opacity 140ms var(--ease-standard);
}
.phase-swap-enter-from,
.phase-swap-leave-to {
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .phase-swap-enter-active,
  .phase-swap-leave-active {
    transition-duration: 0.01ms;
  }
}
</style>
