<script setup lang="ts">
import {
  Check,
  Highlighter,
  LocateFixed,
  MessageSquare,
  PenTool,
  SquareDashed,
  StickyNote,
  Trash2,
} from "@lucide/vue";
import { ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { AnnotationKind } from "../../../../../shared/contracts/generated/spaces/AnnotationKind";
import UiButton from "../../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../../shared/ui/UiIconButton.vue";
import type { SpaceNodeAnnotation } from "./annotation-operations";
import { DEFAULT_HIGHLIGHT_COLOR } from "./annotation-palette";

const props = defineProps<{
  annotation: SpaceNodeAnnotation;
  locationLabel: string;
  active?: boolean;
}>();

const emit = defineEmits<{
  jump: [annotation: SpaceNodeAnnotation];
  saveBody: [annotationId: string, body: string];
  promote: [annotation: SpaceNodeAnnotation];
  revealPromoted: [nodeId: string];
  remove: [annotationId: string];
}>();

const { t } = useI18n();
const editing = ref(false);
const draftBody = ref(props.annotation.body);

watch(
  () => props.annotation.body,
  (next) => {
    if (!editing.value) draftBody.value = next;
  },
);

const KIND_ICONS: Record<AnnotationKind, typeof Highlighter> = {
  highlight: Highlighter,
  comment: MessageSquare,
  area: SquareDashed,
  ink: PenTool,
};

function startEditing() {
  draftBody.value = props.annotation.body;
  editing.value = true;
}

function commitBody() {
  editing.value = false;
  if (draftBody.value.trim() !== props.annotation.body.trim()) {
    emit("saveBody", props.annotation.id, draftBody.value.trim());
  }
}
</script>

<template>
  <div
    class="group rounded-lg border border-stroke-divider/70 bg-surface-raised p-2 transition-colors hover:border-stroke-strong"
    :class="active && 'border-surface-accent/60 ring-1 ring-surface-accent/30'"
  >
    <div class="flex items-center justify-between gap-1">
      <button
        type="button"
        class="flex min-w-0 flex-1 items-center gap-1.5 text-left"
        @click="emit('jump', annotation)"
      >
        <span
          class="size-2 shrink-0 rounded-full border border-black/15"
          :style="{ backgroundColor: annotation.style.color ?? DEFAULT_HIGHLIGHT_COLOR }"
        />
        <component :is="KIND_ICONS[annotation.kind]" class="size-3 shrink-0 text-fg-secondary" />
        <span class="truncate text-caption-sm font-medium text-fg-primary">{{ locationLabel }}</span>
      </button>
      <div class="flex shrink-0 items-center gap-0.5">
        <UiIconButton
          v-if="annotation.promotedNodeId"
          :label="t('spaces.canvas.revealInCanvas')"
          size="sm"
          tooltip
          @click="emit('revealPromoted', annotation.promotedNodeId)"
        >
          <LocateFixed class="size-3" />
        </UiIconButton>
        <UiIconButton
          v-else
          :label="t('spaces.inspector.reader.promoteToNote')"
          size="sm"
          tooltip
          @click="emit('promote', annotation)"
        >
          <StickyNote class="size-3" />
        </UiIconButton>
        <UiIconButton :label="t('common.delete')" size="sm" tooltip @click="emit('remove', annotation.id)">
          <Trash2 class="size-3" />
        </UiIconButton>
      </div>
    </div>

    <button
      v-if="annotation.quote"
      type="button"
      class="mt-1 line-clamp-3 w-full border-l-2 pl-2 text-left text-caption-sm leading-relaxed text-fg-secondary"
      :style="{ borderLeftColor: annotation.style.color ?? DEFAULT_HIGHLIGHT_COLOR }"
      @click="emit('jump', annotation)"
    >
      {{ annotation.quote }}
    </button>

    <div v-if="editing" class="mt-1.5 flex flex-col gap-1">
      <textarea
        v-model="draftBody"
        rows="2"
        :placeholder="t('spaces.inspector.reader.typeHere')"
        class="w-full resize-none rounded-md border border-stroke-default bg-surface-canvas px-2 py-1 text-caption-sm text-fg-primary outline-none focus:border-stroke-focus"
        @keydown.stop
      />
      <div class="flex justify-end gap-1">
        <UiButton size="sm" variant="ghost" @click="editing = false">
          {{ t("common.cancel") }}
        </UiButton>
        <UiButton size="sm" variant="primary" class="gap-1" @click="commitBody">
          <Check class="size-3" />
          <span>{{ t("common.save") }}</span>
        </UiButton>
      </div>
    </div>
    <button
      v-else
      type="button"
      class="mt-1 w-full rounded-sm px-1 py-0.5 text-left text-caption-sm transition-colors hover:bg-surface-control-hover"
      :class="annotation.body ? 'text-fg-primary' : 'text-fg-tertiary'"
      @click="startEditing"
    >
      {{ annotation.body || t("spaces.inspector.reader.addComment") }}
    </button>
  </div>
</template>
