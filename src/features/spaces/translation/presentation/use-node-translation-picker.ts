import { computed, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";
import { useI18n } from "vue-i18n";

import { useAiReadiness } from "../../../../foundation/ai/use-ai-readiness";
import { useRoutedTargetOptions } from "../../../../foundation/ai/use-model-choice-options";
import { TRANSLATION_TARGETS, type TranslationTarget } from "../../ai/translation";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { startDocumentTranslation } from "../document-translation-actions";
import { detectNodeSourceLanguage, suggestTargetLanguage } from "../translatable-node";

/** Shared language suggestion, AI readiness, and routed execution-target selection for translation menus. */
export function useNodeTranslationPicker(node: MaybeRefOrGetter<SpaceCanvasNode>) {
  const { t, locale } = useI18n();
  const { options: executionTargetOptions, targetForId } = useRoutedTargetOptions(() => "translation");
  const selectedExecutionTargetId = shallowRef<string>();

  watch(
    executionTargetOptions,
    (options) => {
      if (
        selectedExecutionTargetId.value &&
        options.some((option) => option.id === selectedExecutionTargetId.value)
      ) {
        return;
      }
      selectedExecutionTargetId.value = options.find((option) => option.preferred)?.id ?? options[0]?.id;
    },
    { immediate: true },
  );

  const recommendedLanguage = computed<TranslationTarget>(() =>
    suggestTargetLanguage(detectNodeSourceLanguage(toValue(node)), locale.value),
  );

  const activeExecutionTargetOption = computed(
    () =>
      executionTargetOptions.value.find((option) => option.id === selectedExecutionTargetId.value) ??
      executionTargetOptions.value.find((option) => option.preferred) ??
      executionTargetOptions.value[0],
  );

  const activeExecutionTarget = computed(() =>
    selectedExecutionTargetId.value ? targetForId(selectedExecutionTargetId.value) : undefined,
  );

  const executionTargetSelectOptions = computed(() =>
    executionTargetOptions.value.map((option) => ({
      value: option.id,
      label: option.name,
      description: option.preferred
        ? [option.description, t("ai.modelChoice.default")].filter(Boolean).join(" · ")
        : option.description,
    })),
  );

  const readiness = useAiReadiness(() => [
    { kind: "routed", purpose: "translation", target: activeExecutionTarget.value },
  ]);

  function selectExecutionTarget(targetId: string) {
    selectedExecutionTargetId.value = targetId;
  }

  function translate(targetLanguage: TranslationTarget) {
    void startDocumentTranslation(toValue(node), targetLanguage, activeExecutionTarget.value);
  }

  return {
    languages: TRANSLATION_TARGETS,
    recommendedLanguage,
    executionTargetOptions,
    executionTargetSelectOptions,
    activeExecutionTargetOption,
    readiness,
    selectExecutionTarget,
    translate,
  };
}
