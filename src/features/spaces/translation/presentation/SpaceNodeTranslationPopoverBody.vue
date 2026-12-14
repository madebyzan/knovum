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
  () => picker.targetOptions.value.length > 1 || picker.readiness.value.state !== "ready",
);

function pickLanguage(targetLanguage: TranslationTarget) {
  emit("close");
  picker.translate(targetLanguage);
}
</script>

<template>
  <div v-if="showHeader" class="border-b border-stroke-divider p-1 pb-2">
    <UiSelect
      v-if="picker.targetOptions.value.length > 1"
      :model-value="picker.activeTargetOption.value?.id ?? ''"
      :options="picker.targetSelectOptions.value"
      :label="t('ai.target.label')"
      @update:model-value="picker.selectTargetId"
    />
    <AiReadinessNotice
      :readiness="picker.readiness.value"
      :class="picker.targetOptions.value.length > 1 ? 'mt-1.5 px-1' : 'px-1'"
    />
  </div>

  <div class="grid grid-cols-2 gap-0.5" :class="showHeader && 'pt-1'">
    <button
      v-for="code in picker.languages"
      :key="code"
      type="button"
      class="flex h-(--knovum-control-height-lg) w-full items-center rounded-md px-2.5 text-left text-label text-fg-primary transition-colors outline-none hover:bg-surface-control-hover focus-visible:ring-2 focus-visible:ring-stroke-focus"
      :class="code === picker.recommendedLanguage.value && 'bg-surface-control/70 font-medium'"
      @click="pickLanguage(code)"
    >
      <span class="truncate">{{ t(LABEL_KEY_BY_TRANSLATION_TARGET[code]) }}</span>
    </button>
  </div>
</template>
