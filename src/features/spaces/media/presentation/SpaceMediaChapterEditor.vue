<script setup lang="ts">
import { Pencil } from "@lucide/vue";
import { computed, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import { formatDurationMs } from "../../../../foundation/media/format-duration";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiDialog from "../../../../shared/ui/UiDialog.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiInput from "../../../../shared/ui/UiInput.vue";
import UiTextarea from "../../../../shared/ui/UiTextarea.vue";
import type { SpaceMediaChapter } from "../../model/media/knowledge";
import { useNodeDraft } from "../../reading/host/info/presentation/use-node-draft";

const props = defineProps<{
  nodeId: string;
  chapter: SpaceMediaChapter;
  index: number;
  active?: boolean;
  disabled?: boolean;
}>();
const emit = defineEmits<{
  seek: [positionMs: number];
  save: [index: number, title: string, summary: string];
  shift: [index: number, direction: -1 | 1];
}>();
const { t } = useI18n();

const dialogOpen = ref(false);
const nodeDraft = useNodeDraft(computed(() => props.nodeId));
watch(dialogOpen, (open) => {
  if (!open) nodeDraft.end();
});
watch(
  () => props.nodeId,
  () => (dialogOpen.value = false),
);
const draft = reactive({ title: props.chapter.title, summary: props.chapter.summary });

function openEdit() {
  if (!nodeDraft.begin()) return;
  draft.title = props.chapter.title;
  draft.summary = props.chapter.summary;
  dialogOpen.value = true;
}

function cancel() {
  dialogOpen.value = false;
  nodeDraft.end();
}

function save() {
  const cleanTitle = draft.title.trim();
  const cleanSummary = draft.summary.trim();
  if (!cleanTitle || !cleanSummary) return;
  nodeDraft.end();
  emit("save", props.index, cleanTitle, cleanSummary);
  dialogOpen.value = false;
}
</script>

<template>
  <article
    class="group -mx-1.5 flex items-start gap-1 rounded-md px-1.5 py-1 transition-colors duration-100 hover:bg-surface-control-hover"
    :class="active ? 'bg-(--knovum-sidebar-item-bg-selected) text-fg-primary' : 'text-fg-secondary'"
  >
    <button
      type="button"
      class="flex min-w-0 flex-1 items-start gap-2 rounded-sm py-0.5 text-left focus-visible:outline-2 focus-visible:outline-stroke-focus"
      :title="t('spaces.transcript.chapters.seek')"
      @click="emit('seek', chapter.startMs)"
    >
      <span
        class="min-w-11 shrink-0 pt-0.5 font-mono text-caption-sm font-medium tabular-nums"
        :class="active ? 'text-fg-accent' : 'text-fg-tertiary'"
      >
        {{ formatDurationMs(chapter.startMs) }}
      </span>
      <span class="min-w-0 flex-1 space-y-0.5">
        <strong class="block text-caption leading-snug font-medium wrap-break-word text-fg-primary">
          {{ chapter.title }}
        </strong>
        <span
          v-if="chapter.summary"
          class="block text-caption-sm leading-relaxed wrap-break-word whitespace-pre-wrap text-fg-tertiary"
        >
          {{ chapter.summary }}
        </span>
      </span>
    </button>

    <UiIconButton
      :label="t('common.edit')"
      tooltip
      size="sm"
      :disabled="disabled || !nodeDraft.available.value"
      class="shrink-0 opacity-0 transition-opacity duration-100 group-focus-within:opacity-100 group-hover:opacity-100"
      @click="openEdit"
    >
      <Pencil class="size-3" />
    </UiIconButton>

    <UiDialog v-model:open="dialogOpen" :title="t('spaces.transcript.chapters.edit')">
      <div class="space-y-4 py-1">
        <label class="block text-caption-sm font-medium text-fg-tertiary">
          {{ t("spaces.transcript.chapters.titleField") }}
          <UiInput v-model="draft.title" class="mt-1 w-full" />
        </label>
        <label class="block text-caption-sm font-medium text-fg-tertiary">
          {{ t("spaces.transcript.chapters.summary") }}
          <UiTextarea v-model="draft.summary" class="mt-1 w-full resize-none" :rows="4" />
        </label>
      </div>
      <template #footer>
        <UiButton size="sm" variant="ghost" @click="cancel">{{ t("common.cancel") }}</UiButton>
        <UiButton
          size="sm"
          variant="primary"
          :disabled="!draft.title.trim() || !draft.summary.trim()"
          @click="save"
        >
          {{ t("common.save") }}
        </UiButton>
      </template>
    </UiDialog>
  </article>
</template>
