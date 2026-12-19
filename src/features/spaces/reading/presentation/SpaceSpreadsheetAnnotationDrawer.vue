<script setup lang="ts">
import { Check, X } from "@lucide/vue";
import { ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import UiButton from "../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import type { SpaceNodeAnnotation } from "../../canvas/host/annotations/annotation-operations";
import {
  ANNOTATION_HIGHLIGHT_SWATCHES,
  DEFAULT_COMMENT_COLOR,
} from "../../canvas/host/annotations/annotation-palette";
import SpaceReadingAnnotation from "../../canvas/host/annotations/SpaceReadingAnnotation.vue";

export interface SheetCommentDraft {
  sheet: string;
  range: string;
  quote: string;
}

const props = defineProps<{
  annotations: readonly SpaceNodeAnnotation[];
  activeAnnotationId?: string | undefined;
  draft?: SheetCommentDraft | undefined;
}>();

const emit = defineEmits<{
  close: [];
  submitDraft: [body: string, color: string];
  cancelDraft: [];
  jump: [annotation: SpaceNodeAnnotation];
  saveBody: [annotationId: string, body: string];
  promote: [annotation: SpaceNodeAnnotation];
  revealPromoted: [nodeId: string];
  remove: [annotationId: string];
}>();

const { t } = useI18n();
const draftBody = ref("");
const draftColor = ref<string>(DEFAULT_COMMENT_COLOR);

watch(
  () => props.draft,
  () => {
    draftBody.value = "";
  },
);

function annotationLabel(annotation: SpaceNodeAnnotation): string {
  const loc = annotation.locator.location;
  if (loc.kind !== "sheet") return t("spaces.inspector.reader.annotations");
  return loc.range ? `${loc.sheet} · ${loc.range}` : loc.sheet;
}

function submit() {
  const trimmed = draftBody.value.trim();
  if (!trimmed) return;
  emit("submitDraft", trimmed, draftColor.value);
  draftBody.value = "";
}
</script>

<template>
  <aside
    data-reader-ignore-selection
    class="flex w-64 shrink-0 flex-col border-l border-stroke-divider bg-surface-panel/95 select-none"
  >
    <div class="flex h-8.5 shrink-0 items-center justify-between border-b border-stroke-divider px-2.5">
      <span class="text-caption-sm font-medium text-fg-primary">
        {{ t("spaces.inspector.reader.annotations") }}
        <span v-if="annotations.length" class="ml-1 text-fg-tertiary tabular-nums">
          {{ annotations.length }}
        </span>
      </span>
      <UiIconButton :label="t('common.close')" size="sm" @click="emit('close')">
        <X class="size-3.5" />
      </UiIconButton>
    </div>

    <div class="min-h-0 flex-1 space-y-2 overflow-y-auto p-2">
      <form
        v-if="draft"
        class="space-y-1.5 rounded-lg border border-stroke-accent/60 bg-surface-raised p-2"
        @submit.prevent="submit"
      >
        <p class="truncate font-mono text-caption-sm font-medium text-fg-accent">
          {{ draft.sheet }} · {{ draft.range }}
        </p>
        <textarea
          v-model="draftBody"
          rows="2"
          :placeholder="t('spaces.inspector.reader.typeHere')"
          class="w-full resize-none rounded-md border border-stroke-default bg-surface-canvas px-2 py-1 text-caption-sm text-fg-primary outline-none focus:border-stroke-focus"
          @keydown.stop
        />
        <div class="flex items-center justify-between gap-1">
          <div class="flex items-center gap-1">
            <button
              v-for="hex in ANNOTATION_HIGHLIGHT_SWATCHES"
              :key="hex"
              type="button"
              :aria-label="`${t('spaces.inspector.reader.addComment')} ${hex}`"
              :aria-pressed="draftColor === hex"
              class="size-3.5 rounded-full border transition-transform hover:scale-110"
              :class="
                draftColor === hex ? 'border-fg-primary ring-2 ring-stroke-focus/50' : 'border-black/15'
              "
              :style="{ backgroundColor: hex }"
              @click="draftColor = hex"
            />
          </div>
          <div class="flex items-center gap-1">
            <UiButton type="button" size="sm" variant="ghost" @click="emit('cancelDraft')">
              {{ t("common.cancel") }}
            </UiButton>
            <UiButton type="submit" size="sm" variant="primary" :disabled="!draftBody.trim()">
              <Check class="size-3" />
            </UiButton>
          </div>
        </div>
      </form>

      <div v-if="annotations.length" class="space-y-1.5">
        <SpaceReadingAnnotation
          v-for="item in annotations"
          :key="item.id"
          :annotation="item"
          :location-label="annotationLabel(item)"
          :active="item.id === activeAnnotationId"
          @jump="emit('jump', $event)"
          @save-body="(id, body) => emit('saveBody', id, body)"
          @promote="emit('promote', $event)"
          @reveal-promoted="emit('revealPromoted', $event)"
          @remove="emit('remove', $event)"
        />
      </div>
      <p v-else-if="!draft" class="p-6 text-center text-caption-sm text-fg-tertiary">
        {{ t("spaces.inspector.reader.noAnnotations") }}
      </p>
    </div>
  </aside>
</template>
