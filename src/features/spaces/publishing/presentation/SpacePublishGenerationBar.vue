<script setup lang="ts">
import { ChevronDown, Square } from "@lucide/vue";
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
import AiExecutionTargetField from "../../ai/presentation/AiExecutionTargetField.vue";

defineProps<{
  generating: boolean;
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

    <UiButton
      v-if="generating"
      size="sm"
      variant="dangerSubtle"
      class="shrink-0 whitespace-nowrap"
      @click="emit('cancel')"
    >
      <Square class="size-3" :stroke-width="1.8" />
      <span>{{ t("common.cancel") }}</span>
    </UiButton>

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
          <button
            type="button"
            class="grid h-7 w-6 place-items-center border-l border-stroke-divider text-fg-tertiary transition-colors duration-120 hover:bg-surface-control-hover hover:text-fg-primary"
            :aria-label="t('spaces.publishing.ai.tone')"
            :title="t('spaces.publishing.ai.tone')"
          >
            <ChevronDown class="size-3" :stroke-width="1.8" />
          </button>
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
