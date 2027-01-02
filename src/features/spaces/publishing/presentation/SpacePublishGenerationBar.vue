<script setup lang="ts">
import { ChevronDown, LoaderCircle, RefreshCw, Sparkles, Square } from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import type { SocialPostLength } from "../../../../shared/contracts/generated/ai/SocialPostLength";
import type { SocialPostTone } from "../../../../shared/contracts/generated/ai/SocialPostTone";
import type { TaskTarget } from "../../../../shared/contracts/generated/ai/TaskTarget";
import UiInput from "../../../../shared/ui/UiInput.vue";
import UiKnovumAiIcon from "../../../../shared/ui/UiKnovumAiIcon.vue";
import UiPopover from "../../../../shared/ui/UiPopover.vue";
import UiSelect, { type SelectOption } from "../../../../shared/ui/UiSelect.vue";
import UiSwitch from "../../../../shared/ui/UiSwitch.vue";
import UiTooltip from "../../../../shared/ui/UiTooltip.vue";
import AiExecutionTargetField from "../../ai/presentation/AiExecutionTargetField.vue";
import type { PublishGenerationPhase } from "../draft-state";

const props = defineProps<{
  isAnyGenerating: boolean;
  generationPhase: PublishGenerationPhase;
  batchProgress: { readonly total: number; readonly completed: number; readonly active: boolean };
  selectedCount: number;
  pendingAiCount: number;
  activeAdapted: boolean;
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
  generatePending: [];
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

const isBatchRunning = computed(() => props.batchProgress.active && props.batchProgress.total > 1);

const runningLabel = computed(() => {
  if (isBatchRunning.value) {
    return t("spaces.publishing.ai.batchProgress", {
      completed: props.batchProgress.completed,
      total: props.batchProgress.total,
    });
  }
  return props.generationPhase === "streaming"
    ? t("spaces.publishing.ai.writing")
    : t("spaces.publishing.ai.thinking");
});

const primaryLabel = computed(() => {
  if (props.selectedCount > 1) {
    if (props.pendingAiCount === props.selectedCount) {
      return t("spaces.publishing.ai.adaptAll", { count: props.selectedCount });
    }
    if (props.pendingAiCount > 0) {
      return t("spaces.publishing.ai.adaptPending", { count: props.pendingAiCount });
    }
    return t("spaces.publishing.ai.rewriteCurrent");
  }
  return props.activeAdapted
    ? t("spaces.publishing.ai.rewriteCurrent")
    : t("spaces.publishing.ai.generateCurrent");
});

function handlePrimaryClick() {
  if (props.selectedCount > 1 && props.pendingAiCount > 0) {
    emit("generatePending");
    return;
  }
  emit("generateCurrent");
}

function triggerMenuAction(action: "current" | "all") {
  styleOpen.value = false;
  if (action === "all") emit("generateAll");
  else emit("generateCurrent");
}
</script>

<template>
  <div class="inline-flex shrink-0 items-center gap-1.5">
    <AiExecutionTargetField
      v-model="aiTarget"
      purpose="writing"
      compact
      ghost
      :disabled="isAnyGenerating"
      class="max-w-38 shrink-0"
    />

    <Transition name="ai-pill" mode="out-in">
      <div
        v-if="isAnyGenerating"
        key="running"
        class="inline-flex h-7 shrink-0 items-center overflow-hidden rounded-md border border-stroke-accent/40 bg-surface-accent-subtle/60"
      >
        <div
          role="status"
          aria-live="polite"
          class="inline-flex items-center gap-1.5 px-2.5 text-caption-sm font-medium text-fg-primary tabular-nums"
        >
          <LoaderCircle class="size-3.5 shrink-0 animate-spin text-fg-accent" :stroke-width="1.8" />
          <Transition name="phase-swap" mode="out-in">
            <span :key="runningLabel" class="whitespace-nowrap">{{ runningLabel }}</span>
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
        key="idle"
        class="inline-flex shrink-0 items-center overflow-hidden rounded-md border border-stroke-divider bg-surface-raised shadow-xs"
      >
        <button
          type="button"
          class="inline-flex h-7 shrink-0 items-center gap-1.5 px-2.5 text-caption-sm font-medium whitespace-nowrap text-fg-primary transition-colors duration-120 hover:bg-surface-control-hover"
          @click="handlePrimaryClick"
        >
          <UiKnovumAiIcon class="size-3.5 shrink-0 text-fg-accent" />
          <span>{{ primaryLabel }}</span>
        </button>

        <UiPopover v-model:open="styleOpen" align="end" class="w-80 space-y-3 p-3.5">
          <template #trigger>
            <UiTooltip :text="t('spaces.publishing.ai.styleOptions')" side="top" :disabled="styleOpen">
              <button
                type="button"
                class="grid h-7 w-6 place-items-center border-l border-stroke-divider text-fg-tertiary transition-colors duration-120 hover:bg-surface-control-hover hover:text-fg-primary"
                :aria-label="t('spaces.publishing.ai.styleOptions')"
              >
                <ChevronDown class="size-3" :stroke-width="1.75" />
              </button>
            </UiTooltip>
          </template>

          <div v-if="selectedCount > 1" class="space-y-0.5 border-b border-stroke-divider pb-2.5">
            <button
              type="button"
              class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-caption text-fg-primary transition-colors duration-100 hover:bg-surface-control-hover"
              @click="triggerMenuAction('current')"
            >
              <Sparkles class="size-3.5 shrink-0 text-fg-accent" :stroke-width="1.6" />
              <span>{{ t("spaces.publishing.ai.rewriteCurrent") }}</span>
            </button>
            <button
              type="button"
              class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-caption text-fg-primary transition-colors duration-100 hover:bg-surface-control-hover"
              @click="triggerMenuAction('all')"
            >
              <RefreshCw class="size-3.5 shrink-0 text-fg-secondary" :stroke-width="1.6" />
              <span>{{ t("spaces.publishing.ai.regenerateAll", { count: selectedCount }) }}</span>
            </button>
          </div>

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
            <span class="text-caption text-fg-secondary">{{
              t("spaces.publishing.ai.includeCitations")
            }}</span>
            <UiSwitch v-model="includeCitations" :label="t('spaces.publishing.ai.includeCitations')" />
          </div>

          <p v-if="lastError" class="text-caption-sm text-fg-danger">{{ lastError }}</p>
        </UiPopover>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.ai-pill-enter-active,
.ai-pill-leave-active,
.phase-swap-enter-active,
.phase-swap-leave-active {
  transition: opacity 140ms var(--ease-standard);
}
.ai-pill-enter-from,
.ai-pill-leave-to,
.phase-swap-enter-from,
.phase-swap-leave-to {
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .ai-pill-enter-active,
  .ai-pill-leave-active,
  .phase-swap-enter-active,
  .phase-swap-leave-active {
    transition-duration: 0.01ms;
  }
}
</style>
