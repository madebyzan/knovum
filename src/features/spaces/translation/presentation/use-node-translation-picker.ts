import { computed, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";
import { useI18n } from "vue-i18n";

import { useAiReadiness } from "../../../../foundation/ai/use-ai-readiness";
import { useRoutedTargetOptions } from "../../../../foundation/ai/use-model-choice-options";
import { TRANSLATION_TARGETS, type TranslationTarget } from "../../ai/translation";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { startDocumentTranslation } from "../document-translation-actions";
import { detectNodeSourceLanguage, suggestTargetLanguage } from "../translatable-node";

/** Shared language suggestion, AI readiness, and routed-target selection for translation menus. */
export function useNodeTranslationPicker(node: MaybeRefOrGetter<SpaceCanvasNode>) {
  const { t, locale } = useI18n();
  const { options: targetOptions, targetForId } = useRoutedTargetOptions(() => "translation");
  const chosenTargetId = shallowRef<string>();

  watch(
    targetOptions,
    (options) => {
      if (chosenTargetId.value && options.some((option) => option.id === chosenTargetId.value)) return;
      chosenTargetId.value = options.find((option) => option.preferred)?.id ?? options[0]?.id;
    },
    { immediate: true },
  );

  const recommendedLanguage = computed<TranslationTarget>(() =>
    suggestTargetLanguage(detectNodeSourceLanguage(toValue(node)), locale.value),
  );

  const activeTargetOption = computed(
    () =>
      targetOptions.value.find((option) => option.id === chosenTargetId.value) ??
      targetOptions.value.find((option) => option.preferred) ??
      targetOptions.value[0],
  );

  const activeTarget = computed(() => (chosenTargetId.value ? targetForId(chosenTargetId.value) : undefined));

  const targetSelectOptions = computed(() =>
    targetOptions.value.map((option) => ({
      value: option.id,
      label: option.name,
      description: option.preferred
        ? [option.description, t("ai.modelChoice.default")].filter(Boolean).join(" · ")
        : option.description,
    })),
  );

  const readiness = useAiReadiness(() => [
    { kind: "routed", purpose: "translation", target: activeTarget.value },
  ]);

  function selectTargetId(id: string) {
    chosenTargetId.value = id;
  }

  function translate(targetLanguage: TranslationTarget) {
    void startDocumentTranslation(toValue(node), targetLanguage, activeTarget.value);
  }

  return {
    languages: TRANSLATION_TARGETS,
    recommendedLanguage,
    targetOptions,
    targetSelectOptions,
    activeTargetOption,
    readiness,
    selectTargetId,
    translate,
  };
}
