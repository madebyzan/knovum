<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import AiReadinessNotice from "../../../../foundation/ai/AiReadinessNotice.vue";
import UiSelect from "../../../../shared/ui/UiSelect.vue";
import { LABEL_KEY_BY_TRANSLATION_TARGET, type TranslationTarget } from "../../ai/translation";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { useNodeTranslationPicker } from "./use-node-translation-picker";

const props = defineProps<{
  node: SpaceCanvasNode;
}>();

const emit = defineEmits<{
  close: [];
}>();

const { t } = useI18n();
const picker = useNodeTranslationPicker(() => props.node);

const showHeader = computed(
  () => picker.executionTargetOptions.value.length > 1 || picker.readiness.value.state !== "ready",
);

function handleSelectLanguage(targetLanguage: TranslationTarget) {
  emit("close");
  picker.translate(targetLanguage);
}
</script>

<template>
  <div v-if="showHeader" class="border-b border-stroke-divider p-1 pb-2">
    <UiSelect
      v-if="picker.executionTargetOptions.value.length > 1"
      :model-value="picker.activeExecutionTargetOption.value?.id ?? ''"
      :options="picker.executionTargetSelectOptions.value"
      :label="t('ai.target.label')"
      @update:model-value="picker.selectExecutionTarget"
    />
    <AiReadinessNotice
      :readiness="picker.readiness.value"
      :class="picker.executionTargetOptions.value.length > 1 ? 'mt-1.5 px-1' : 'px-1'"
    />
  </div>

  <div class="grid grid-cols-2 gap-0.5" :class="showHeader && 'pt-1'">
    <button
      v-for="language in picker.languages"
      :key="language"
      type="button"
      class="flex h-(--knovum-control-height-lg) w-full items-center rounded-md px-2.5 text-left text-label text-fg-primary transition-colors outline-none hover:bg-surface-control-hover focus-visible:ring-2 focus-visible:ring-stroke-focus"
      :class="language === picker.recommendedLanguage.value && 'bg-surface-control/70 font-medium'"
      @click="handleSelectLanguage(language)"
    >
      <span class="truncate">{{ t(LABEL_KEY_BY_TRANSLATION_TARGET[language]) }}</span>
    </button>
  </div>
</template>
