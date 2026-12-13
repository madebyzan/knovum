<script setup lang="ts">
import { ArrowRight, Cloud, CopyPlus, Replace, ShieldCheck } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import AiExecutionTargetField from "../../../../foundation/ai/AiExecutionTargetField.vue";
import type { TaskTarget } from "../../../../shared/contracts/generated/ai/TaskTarget";
import type { DocumentOutputFormat } from "../../../../shared/contracts/generated/spaces/DocumentOutputFormat";
import UiSelect from "../../../../shared/ui/UiSelect.vue";
import {
  LABEL_KEY_BY_TRANSLATION_TARGET,
  TRANSLATION_TARGETS,
  type TranslationTarget,
} from "../../ai/translation";
import type { TranslationPrivacyInfo } from "../translatable-node";

const props = defineProps<{
  detectedLanguage?: TranslationTarget | undefined;
  canReplaceInPlace: boolean;
  privacy: TranslationPrivacyInfo;
  busy: boolean;
}>();

const sourceLanguage = defineModel<TranslationTarget | "auto">("sourceLanguage", { required: true });
const targetLanguage = defineModel<TranslationTarget>("targetLanguage", { required: true });
const mode = defineModel<"copy" | "replace">("mode", { required: true });
const outputFormat = defineModel<DocumentOutputFormat>("outputFormat", { required: true });
const preserveMixed = defineModel<boolean>("preserveMixed", { required: true });
const selectedTarget = defineModel<TaskTarget | undefined>("selectedTarget");

const { t } = useI18n();

const sourceLanguageOptions = computed(() => [
  {
    value: "auto",
    label: props.detectedLanguage
      ? t("spaces.translation.source.autoDetected", {
          language: t(LABEL_KEY_BY_TRANSLATION_TARGET[props.detectedLanguage]),
        })
      : t("spaces.translation.source.auto"),
  },
  ...TRANSLATION_TARGETS.map((code) => ({
    value: code,
    label: t(LABEL_KEY_BY_TRANSLATION_TARGET[code]),
  })),
]);

const targetLanguageOptions = computed(() =>
  TRANSLATION_TARGETS.map((code) => ({
    value: code,
    label: t(LABEL_KEY_BY_TRANSLATION_TARGET[code]),
  })),
);

const outputFormatOptions = computed(() => [
  { value: "markdown", label: t("spaces.translation.formats.markdown") },
  { value: "pdf", label: t("spaces.translation.formats.pdf") },
  { value: "docx", label: t("spaces.translation.formats.docx") },
]);

function modeButtonClass(active: boolean) {
  return active
    ? "border-stroke-accent bg-surface-accent-subtle text-fg-primary"
    : "border-stroke-default bg-surface-panel text-fg-secondary hover:bg-surface-control-hover";
}
</script>

<template>
  <div class="space-y-3">
    <div class="grid grid-cols-[1fr_auto_1fr] items-end gap-1.5">
      <label class="min-w-0 space-y-1">
        <span class="block text-caption-sm font-medium text-fg-secondary">
          {{ t("spaces.translation.source.label") }}
        </span>
        <UiSelect
          :model-value="sourceLanguage"
          :label="t('spaces.translation.source.label')"
          :options="sourceLanguageOptions"
          :disabled="busy"
          size="sm"
          @update:model-value="sourceLanguage = $event as TranslationTarget | 'auto'"
        />
      </label>
      <ArrowRight class="mb-2 size-3.5 text-fg-tertiary" />
      <label class="min-w-0 space-y-1">
        <span class="block text-caption-sm font-medium text-fg-secondary">
          {{ t("spaces.translation.target.label") }}
        </span>
        <UiSelect
          :model-value="targetLanguage"
          :label="t('spaces.translation.target.label')"
          :options="targetLanguageOptions"
          :disabled="busy"
          size="sm"
          @update:model-value="targetLanguage = $event as TranslationTarget"
        />
      </label>
    </div>

    <div class="space-y-1.5">
      <span class="block text-caption-sm font-medium text-fg-secondary">
        {{ t("spaces.translation.mode.label") }}
      </span>
      <div class="grid gap-1.5" :class="canReplaceInPlace ? 'grid-cols-2' : 'grid-cols-1'">
        <button
          type="button"
          :disabled="busy"
          class="flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-caption transition-colors"
          :class="modeButtonClass(mode === 'copy')"
          @click="mode = 'copy'"
        >
          <CopyPlus class="size-3.5 shrink-0" />
          <span class="truncate font-medium">{{ t("spaces.translation.mode.copy") }}</span>
        </button>
        <button
          v-if="canReplaceInPlace"
          type="button"
          :disabled="busy"
          class="flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-caption transition-colors"
          :class="modeButtonClass(mode === 'replace')"
          @click="mode = 'replace'"
        >
          <Replace class="size-3.5 shrink-0" />
          <span class="truncate font-medium">{{ t("spaces.translation.mode.replace") }}</span>
        </button>
      </div>
    </div>

    <label v-if="mode === 'copy'" class="block space-y-1">
      <span class="block text-caption-sm font-medium text-fg-secondary">
        {{ t("spaces.translation.formats.label") }}
      </span>
      <UiSelect
        :model-value="outputFormat"
        :label="t('spaces.translation.formats.label')"
        :options="outputFormatOptions"
        :disabled="busy"
        size="sm"
        @update:model-value="outputFormat = $event as DocumentOutputFormat"
      />
    </label>

    <label class="flex cursor-pointer items-center gap-2 text-caption text-fg-secondary">
      <input
        v-model="preserveMixed"
        type="checkbox"
        :disabled="busy"
        class="size-3.5 rounded accent-surface-accent"
      />
      <span>{{ t("spaces.translation.preserveMixedLanguage") }}</span>
    </label>

    <div class="space-y-1.5">
      <AiExecutionTargetField v-model="selectedTarget" purpose="translation" compact :disabled="busy" />
      <p
        v-if="privacy.kind !== 'unconfigured'"
        class="flex items-center gap-1.5 rounded-md px-2 py-1 text-caption-sm text-fg-secondary"
        :class="privacy.kind === 'local' ? 'bg-surface-success-subtle' : 'bg-surface-warning-subtle'"
      >
        <ShieldCheck v-if="privacy.kind === 'local'" class="size-3 shrink-0 text-fg-success" />
        <Cloud v-else class="size-3 shrink-0 text-fg-warning" />
        <span>
          {{
            privacy.kind === "local"
              ? t("spaces.translation.privacy.local", { provider: privacy.providerLabel ?? "" })
              : t("spaces.translation.privacy.cloud", { provider: privacy.providerLabel ?? "" })
          }}
        </span>
      </p>
    </div>
  </div>
</template>
