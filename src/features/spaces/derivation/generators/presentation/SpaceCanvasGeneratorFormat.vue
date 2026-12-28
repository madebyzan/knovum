<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { documentOutputFormats } from "../../../../../shared/contracts/generated/spaces/contract-values";
import type { DocumentOutputFormat } from "../../../../../shared/contracts/generated/spaces/DocumentOutputFormat";
import UiSelect from "../../../../../shared/ui/UiSelect.vue";
import type { CanvasGenerator } from "../canvas-generator";
import { useCanvasGeneratorStore } from "../generator-store";

/** Deliverable format selector for the canvas document generator (Markdown, PDF, DOCX, PPTX, TXT). */
const props = defineProps<{ generator: CanvasGenerator }>();
const { t } = useI18n();
const store = useCanvasGeneratorStore();

const outputFormat = computed({
  get: () => props.generator.outputFormat,
  set: (value: string) => {
    const matched = documentOutputFormats.find((candidate) => candidate === value);
    if (matched) store.update(props.generator.id, { outputFormat: matched as DocumentOutputFormat });
  },
});

const formatOptions = computed(() =>
  documentOutputFormats.map((value) => ({
    value,
    label: t(`spaces.creation.generator.outputFormats.${value}`),
  })),
);
</script>

<template>
  <UiSelect
    v-if="generator.kind === 'document'"
    v-model="outputFormat"
    data-generator-output-format
    :label="t('spaces.creation.generator.outputFormat')"
    :options="formatOptions"
    size="sm"
    class="h-6.5 w-auto min-w-0 shrink-0 gap-1 rounded-md border-transparent bg-surface-control/60 px-2 text-caption font-medium text-fg-secondary shadow-none hover:border-transparent hover:bg-surface-control hover:text-fg-primary"
  />
</template>
