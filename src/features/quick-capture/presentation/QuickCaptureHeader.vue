<script setup lang="ts">
import {
  ChevronDown,
  Code2,
  FileText,
  Folder,
  Image as ImageIcon,
  Inbox,
  Link2,
  Quote,
} from "@lucide/vue";
import { useI18n } from "vue-i18n";

import { isMac } from "../../../foundation/desktop/host-platform";
import type { DetectedCaptureKind } from "../quick-capture-classifier";
import type { SelectedDestination } from "../quick-capture-submission";

defineProps<{
  destination: SelectedDestination;
  sourceApp: string | null;
  detectedKind: DetectedCaptureKind;
  highlighted?: boolean;
}>();

const emit = defineEmits<{
  openPicker: [];
  dismiss: [];
  dragStart: [];
}>();

const { t } = useI18n();
const pickerShortcutLabel = isMac() ? "⌘K" : "Ctrl+K";
</script>

<template>
  <header
    class="flex shrink-0 items-center justify-between gap-2 px-4 pt-3 pb-1.5"
    @mousedown.self="emit('dragStart')"
  >
    <div class="flex h-6 min-w-0 items-center gap-2" @mousedown.self="emit('dragStart')">
      <button
        type="button"
        data-testid="qc-destination-trigger"
        class="group -ml-1.5 inline-flex h-6 max-w-[300px] items-center gap-1.5 rounded-md px-1.5 text-caption font-medium text-fg-secondary transition-colors duration-150 ease-standard hover:bg-surface-control-hover hover:text-fg-primary active:bg-surface-control-pressed"
        :class="highlighted ? 'qc-dest-pulse' : ''"
        @click="emit('openPicker')"
      >
        <Inbox
          v-if="destination.isInbox"
          class="size-3.5 shrink-0 text-fg-tertiary transition-colors group-hover:text-fg-secondary"
        />
        <Folder
          v-else
          class="size-3.5 shrink-0 text-fg-tertiary transition-colors group-hover:text-fg-secondary"
        />
        <span class="truncate">
          {{ destination.spaceTitle }}
          <template v-if="destination.sectionTitle">
            <span class="mx-0.5 text-fg-tertiary">/</span>
            {{ destination.sectionTitle }}
          </template>
        </span>
        <ChevronDown
          class="size-3 shrink-0 text-fg-tertiary opacity-60 transition-opacity duration-150 group-hover:opacity-100"
        />
        <kbd
          class="ml-0.5 hidden rounded border border-stroke-default bg-surface-panel px-1 py-px font-mono text-[9px] leading-none text-fg-tertiary group-hover:inline-block"
        >
          {{ pickerShortcutLabel }}
        </kbd>
      </button>

      <template v-if="sourceApp">
        <span class="h-3 w-px shrink-0 bg-stroke-default" aria-hidden="true" />
        <span
          class="truncate text-caption text-fg-tertiary"
          @mousedown="emit('dragStart')"
        >
          {{ t("quickCapture.context.fromApp", { app: sourceApp }) }}
        </span>
      </template>
    </div>

    <div class="flex shrink-0 items-center gap-1.5">
      <span
        v-if="detectedKind !== 'note'"
        class="inline-flex h-5 items-center gap-1 rounded-full bg-surface-accent-subtle px-2 text-caption-sm font-medium text-fg-accent"
      >
        <Link2 v-if="detectedKind === 'webpage'" class="size-3" />
        <Code2 v-else-if="detectedKind === 'code'" class="size-3" />
        <Quote v-else-if="detectedKind === 'selection'" class="size-3" />
        <ImageIcon v-else-if="detectedKind === 'image'" class="size-3" />
        <FileText v-else class="size-3" />
        {{ t(`quickCapture.kinds.${detectedKind}`) }}
      </span>

      <button
        type="button"
        class="inline-flex h-5 items-center rounded border border-stroke-default bg-surface-panel px-1.5 font-mono text-[10px] leading-none text-fg-tertiary transition-colors duration-150 ease-standard hover:border-stroke-default-hover hover:bg-surface-control-hover hover:text-fg-secondary active:bg-surface-control-pressed"
        @click="emit('dismiss')"
      >
        Esc
      </button>
    </div>
  </header>
</template>
