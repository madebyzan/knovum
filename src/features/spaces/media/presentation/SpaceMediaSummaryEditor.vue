<script setup lang="ts">
import { Check, Pencil, RotateCcw, X } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { ModelChoiceOption } from "../../../../foundation/ai/model-choice";
import ModelChoiceTrigger from "../../../../foundation/ai/ModelChoiceTrigger.vue";
import UiExpandableText from "../../../../shared/ui/UiExpandableText.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiTextarea from "../../../../shared/ui/UiTextarea.vue";
import { useNodeDraft } from "../../reading/host/info/presentation/use-node-draft";

const props = defineProps<{
  nodeId: string;
  summary: string;
  disabled?: boolean;
  canRegenerate?: boolean;
  regenerateDisabledReason?: string | undefined;
  regenerateOptions?: readonly ModelChoiceOption[] | undefined;
}>();
const emit = defineEmits<{ save: [summary: string]; regenerate: [targetId?: string] }>();
const { t } = useI18n();
const editing = ref(false);
const draft = ref(props.summary);
const nodeDraft = useNodeDraft(computed(() => props.nodeId));
watch(
  () => props.nodeId,
  () => (editing.value = false),
);
watch(
  () => props.summary,
  (value) => {
    if (!editing.value) draft.value = value;
  },
);
function beginSummaryEdit() {
  if (!nodeDraft.begin()) return;
  draft.value = props.summary;
  editing.value = true;
}
function cancelSummaryEdit() {
  nodeDraft.end();
  draft.value = props.summary;
  editing.value = false;
}
function saveMediaSummary() {
  const cleanSummary = draft.value.trim();
  if (!cleanSummary) return;
  nodeDraft.end();
  emit("save", cleanSummary);
  editing.value = false;
}
</script>

<template>
  <div>
    <div class="flex items-center gap-1">
      <h4 class="flex-1 text-caption font-medium text-fg-tertiary">
        {{ t("spaces.media.analysis.summary") }}
      </h4>
      <template v-if="editing">
        <UiIconButton :label="t('common.cancel')" tooltip size="sm" @click="cancelSummaryEdit"
          ><X class="size-3"
        /></UiIconButton>
        <UiIconButton
          :label="t('common.save')"
          tooltip
          size="sm"
          :disabled="!draft.trim()"
          @click="saveMediaSummary"
          ><Check class="size-3"
        /></UiIconButton>
      </template>
      <template v-else>
        <ModelChoiceTrigger
          :options="regenerateOptions ?? []"
          :disabled="!canRegenerate || !nodeDraft.available.value"
          @select="(id) => emit('regenerate', id)"
        >
          <template #trigger="{ multiple }">
            <UiIconButton
              :label="regenerateDisabledReason || t('spaces.media.analysis.insights.regenerate')"
              tooltip
              size="sm"
              :disabled="!canRegenerate || !nodeDraft.available.value"
              @click="!multiple && emit('regenerate')"
              ><RotateCcw class="size-3"
            /></UiIconButton>
          </template>
        </ModelChoiceTrigger>
        <UiIconButton
          :label="t('common.edit')"
          tooltip
          size="sm"
          :disabled="disabled || !nodeDraft.available.value"
          @click="beginSummaryEdit"
          ><Pencil class="size-3"
        /></UiIconButton>
      </template>
    </div>
    <UiTextarea
      v-if="editing"
      v-model="draft"
      class="mt-1.5"
      :rows="5"
      @keydown.esc.stop.prevent="cancelSummaryEdit"
      @keydown.meta.enter.stop.prevent="saveMediaSummary"
      @keydown.ctrl.enter.stop.prevent="saveMediaSummary"
    />
    <UiExpandableText
      v-else
      :text="summary"
      :clamp-lines="4"
      class="mt-1 text-body leading-relaxed text-fg-secondary"
    />
  </div>
</template>
