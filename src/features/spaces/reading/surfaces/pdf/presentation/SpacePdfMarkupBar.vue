<script setup lang="ts">
import { Check, Highlighter, MessageSquarePlus, MousePointer2, PenTool, SquareDashed } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import UiButton from "../../../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../../../shared/ui/UiIconButton.vue";
import {
  ANNOTATION_HIGHLIGHT_SWATCHES,
  ANNOTATION_INK_SWATCHES,
  ANNOTATION_INK_WIDTHS,
} from "../../../../canvas/host/annotations/annotation-palette";
import type { PdfMarkupState } from "./use-pdf-markup";

const MARKUP_TOOLS = [
  { id: "none" as const, icon: MousePointer2, labelKey: "spaces.canvas.tools.select", tooltip: false },
  {
    id: "highlight" as const,
    icon: Highlighter,
    labelKey: "spaces.inspector.reader.highlight",
    tooltip: true,
  },
  {
    id: "comment" as const,
    icon: MessageSquarePlus,
    labelKey: "spaces.inspector.reader.addComment",
    tooltip: true,
  },
  {
    id: "area" as const,
    icon: SquareDashed,
    labelKey: "spaces.inspector.reader.areaAnnotate",
    tooltip: true,
  },
  { id: "ink" as const, icon: PenTool, labelKey: "spaces.inspector.reader.draw", tooltip: true },
] as const;

defineProps<{ markup: PdfMarkupState }>();
const emit = defineEmits<{ done: [] }>();
const { t } = useI18n();
</script>

<template>
  <div
    data-reader-ignore-selection
    class="flex min-h-8.5 shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-stroke-divider/70 bg-surface-raised px-3 py-1 select-none"
  >
    <div class="flex flex-wrap items-center gap-1.5">
      <div class="inline-flex rounded-md border border-stroke-divider bg-surface-control p-0.5">
        <UiIconButton
          v-for="item in MARKUP_TOOLS"
          :key="item.id"
          :label="t(item.labelKey)"
          size="sm"
          :tooltip="item.tooltip"
          :class="
            markup.tool.value === item.id &&
            (item.id === 'none'
              ? 'bg-surface-raised text-fg-primary shadow-2xs'
              : 'bg-surface-raised text-fg-accent shadow-2xs')
          "
          @click="markup.selectTool(item.id)"
        >
          <component :is="item.icon" class="size-3.5" />
        </UiIconButton>
      </div>

      <div
        v-if="
          markup.tool.value === 'highlight' || markup.tool.value === 'comment' || markup.tool.value === 'area'
        "
        class="flex items-center gap-1"
      >
        <button
          v-for="hex in ANNOTATION_HIGHLIGHT_SWATCHES"
          :key="hex"
          type="button"
          :aria-label="`${t('spaces.inspector.reader.highlight')} ${hex}`"
          :aria-pressed="markup.highlightColor.value === hex"
          class="size-4 rounded-full border transition-transform hover:scale-110"
          :class="
            markup.highlightColor.value === hex
              ? 'border-fg-primary ring-2 ring-stroke-focus/50'
              : 'border-black/15'
          "
          :style="{ backgroundColor: hex }"
          @click="markup.setHighlightColor(hex)"
        />
      </div>

      <template v-else-if="markup.tool.value === 'ink'">
        <div class="flex items-center gap-1">
          <button
            v-for="hex in ANNOTATION_INK_SWATCHES"
            :key="hex"
            type="button"
            :aria-label="`${t('spaces.inspector.reader.draw')} ${hex}`"
            :aria-pressed="markup.inkColor.value === hex"
            class="size-3.5 rounded-full border transition-transform hover:scale-110"
            :class="
              markup.inkColor.value === hex
                ? 'border-fg-primary ring-2 ring-stroke-focus/50'
                : 'border-black/15'
            "
            :style="{ backgroundColor: hex }"
            @click="markup.setInkColor(hex)"
          />
        </div>
        <span class="h-3.5 w-px bg-stroke-divider" />
        <div class="inline-flex items-center gap-0.5">
          <button
            v-for="width in ANNOTATION_INK_WIDTHS"
            :key="width"
            type="button"
            :aria-label="`${t('spaces.inspector.reader.draw')} ${width}px`"
            :aria-pressed="markup.inkWidth.value === width"
            class="grid size-5 place-items-center rounded-sm transition-colors"
            :class="
              markup.inkWidth.value === width
                ? 'bg-surface-control text-fg-primary'
                : 'text-fg-secondary hover:bg-surface-control-hover'
            "
            @click="markup.setInkWidth(width)"
          >
            <span
              class="rounded-full bg-current"
              :style="{ width: `${width + 3}px`, height: `${width + 3}px` }"
            />
          </button>
        </div>
      </template>
    </div>

    <div class="ml-auto flex shrink-0 items-center gap-1">
      <UiButton variant="secondary" size="sm" class="gap-1" @click="emit('done')">
        <Check class="size-3" />
        <span>{{ t("common.done") }}</span>
      </UiButton>
    </div>
  </div>
</template>
