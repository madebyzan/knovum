<script setup lang="ts">
import {
  Copy,
  FilePlus2,
  Highlighter,
  ListPlus,
  MessageSquarePlus,
  MessageSquareQuote,
  StickyNote,
} from "@lucide/vue";
import { useElementSize } from "@vueuse/core";
import { clamp } from "es-toolkit";
import { computed, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiTooltip from "../../../../shared/ui/UiTooltip.vue";
import { useNodeActionBarDensity } from "../../canvas/workbench/presentation/selection/use-node-action-bar-density";
import SpaceReaderAnnotationTray from "./SpaceReaderAnnotationTray.vue";
import type { AppendNoteTarget } from "./use-reader-capture";
import type { SourceReaderSelectionAnchor } from "./use-reader-selection";

const EDGE_MARGIN = 8;

const props = defineProps<{
  anchor: SourceReaderSelectionAnchor;
  containerWidth: number;
  canSave: boolean;
  canAnnotate: boolean;
  selectedAppendTarget?: AppendNoteTarget | undefined;
  existingNoteTargets: readonly AppendNoteTarget[];
}>();

const emit = defineEmits<{
  createNote: [];
  createEvidence: [];
  highlight: [color: string];
  comment: [body: string, color: string];
  append: [targetId?: string];
  ask: [];
  copy: [];
}>();

const { locale, t } = useI18n();
const bar = useTemplateRef<HTMLElement>("bar");
const tray = shallowRef<"note" | "highlight" | "comment" | undefined>();
const hasAppend = computed(() => Boolean(props.selectedAppendTarget || props.existingNoteTargets.length));
const availableWidth = computed(() => Math.max(0, props.containerWidth - EDGE_MARGIN * 2));
const contentIdentity = computed(() => `${locale.value}:${hasAppend.value}:${props.canAnnotate}`);
const { compact, ready } = useNodeActionBarDensity(bar, availableWidth, contentIdentity);
const { width: barWidth } = useElementSize(bar);

const clampedLeft = computed(() => {
  if (props.containerWidth <= 0 || barWidth.value <= 0) return props.anchor.left;
  const half = barWidth.value / 2;
  const minLeft = half + EDGE_MARGIN;
  const maxLeft = Math.max(minLeft, props.containerWidth - half - EDGE_MARGIN);
  return clamp(props.anchor.left, minLeft, maxLeft);
});

const barStyle = computed(() => ({
  left: `${clampedLeft.value}px`,
  top: `${props.anchor.top}px`,
  maxWidth: availableWidth.value > 0 ? `${availableWidth.value}px` : undefined,
}));

watch(
  () => props.selectedAppendTarget,
  () => {
    if (tray.value === "note") tray.value = undefined;
  },
);
watch(
  () => props.canAnnotate,
  (allowed) => {
    if (!allowed && (tray.value === "highlight" || tray.value === "comment")) tray.value = undefined;
  },
);

function toggleTray(next: "highlight" | "comment") {
  tray.value = tray.value === next ? undefined : next;
}

function handleAppendTrigger() {
  if (props.selectedAppendTarget) {
    emit("append", props.selectedAppendTarget.id);
    return;
  }
  tray.value = tray.value === "note" ? undefined : "note";
}

function chooseNote(targetId: string) {
  tray.value = undefined;
  emit("append", targetId);
}
</script>

<template>
  <div
    ref="bar"
    class="absolute z-30 -translate-x-1/2"
    :class="[
      anchor.placement === 'top' && '-translate-y-full',
      availableWidth > 0 && !ready ? 'invisible' : 'visible',
    ]"
    :style="barStyle"
    @mousedown.prevent
  >
    <div
      role="toolbar"
      :aria-label="t('spaces.conversation.capture.selection')"
      class="flex flex-col rounded-panel border border-stroke-strong bg-surface-overlay p-1 shadow-popover backdrop-blur-md select-none"
    >
      <div class="flex items-center gap-0.5 whitespace-nowrap">
        <UiTooltip :text="t('spaces.conversation.capture.saveSelection')" :disabled="!compact" side="top">
          <button
            type="button"
            :aria-label="t('spaces.conversation.capture.saveSelection')"
            :disabled="!canSave"
            class="inline-flex h-7 shrink-0 items-center justify-center rounded-md text-caption font-medium text-fg-primary transition-colors hover:bg-surface-control-hover active:bg-surface-control-pressed disabled:opacity-40"
            :class="compact ? 'w-7 px-0' : 'gap-1.5 px-2.5'"
            @click="emit('createNote')"
          >
            <StickyNote class="size-3.5 shrink-0 text-fg-secondary" :stroke-width="1.65" />
            <span v-if="!compact" class="whitespace-nowrap">{{
              t("spaces.conversation.capture.saveSelection")
            }}</span>
          </button>
        </UiTooltip>
        <UiTooltip :text="t('spaces.conversation.evidence.extract')" :disabled="!compact" side="top">
          <button
            type="button"
            :aria-label="t('spaces.conversation.evidence.extract')"
            :disabled="!canSave"
            class="inline-flex h-7 shrink-0 items-center justify-center rounded-md text-caption font-medium text-fg-primary transition-colors hover:bg-surface-control-hover active:bg-surface-control-pressed disabled:opacity-40"
            :class="compact ? 'w-7 px-0' : 'gap-1.5 px-2.5'"
            @click="emit('createEvidence')"
          >
            <FilePlus2 class="size-3.5 shrink-0 text-fg-secondary" :stroke-width="1.65" />
            <span v-if="!compact" class="whitespace-nowrap">{{
              t("spaces.conversation.evidence.extract")
            }}</span>
          </button>
        </UiTooltip>
        <span class="mx-1 h-4 w-px shrink-0 bg-stroke-divider" aria-hidden="true" />
        <template v-if="canAnnotate">
          <UiIconButton
            :label="t('spaces.inspector.reader.highlight')"
            tooltip
            size="sm"
            :class="tray === 'highlight' && 'bg-surface-control text-fg-accent'"
            @click="toggleTray('highlight')"
          >
            <Highlighter class="size-3.5" />
          </UiIconButton>
          <UiIconButton
            :label="t('spaces.inspector.reader.addComment')"
            tooltip
            size="sm"
            :class="tray === 'comment' && 'bg-surface-control text-fg-accent'"
            @click="toggleTray('comment')"
          >
            <MessageSquarePlus class="size-3.5" />
          </UiIconButton>
        </template>
        <UiIconButton
          v-if="hasAppend"
          :label="
            selectedAppendTarget
              ? t('spaces.conversation.capture.appendTo', { title: selectedAppendTarget.title })
              : t('spaces.conversation.capture.appendTo', { title: '…' })
          "
          tooltip
          size="sm"
          @click="handleAppendTrigger"
        >
          <ListPlus class="size-3.5" />
        </UiIconButton>
        <UiIconButton
          :label="t('spaces.conversation.capture.followUp')"
          tooltip
          size="sm"
          @click="emit('ask')"
        >
          <MessageSquareQuote class="size-3.5" />
        </UiIconButton>
        <UiIconButton :label="t('spaces.conversation.messages.copy')" tooltip size="sm" @click="emit('copy')">
          <Copy class="size-3.5" />
        </UiIconButton>
      </div>
      <SpaceReaderAnnotationTray
        v-if="canAnnotate && (tray === 'highlight' || tray === 'comment')"
        :mode="tray"
        @highlight="(color) => ((tray = undefined), emit('highlight', color))"
        @comment="(body, color) => ((tray = undefined), emit('comment', body, color))"
      />
      <div
        v-if="tray === 'note' && !selectedAppendTarget && existingNoteTargets.length"
        class="mt-1 max-h-44 min-w-48 overflow-y-auto border-t border-stroke-divider pt-1"
      >
        <button
          v-for="target in existingNoteTargets"
          :key="target.id"
          type="button"
          class="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-caption text-fg-primary hover:bg-surface-control-hover"
          @click="chooseNote(target.id)"
        >
          <StickyNote class="size-3.5 shrink-0 text-fg-tertiary" />
          <span class="truncate">{{ target.title }}</span>
        </button>
      </div>
    </div>
  </div>
</template>
