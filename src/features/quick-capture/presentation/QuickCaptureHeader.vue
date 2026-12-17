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

import type { DetectedCaptureKind } from "../quick-capture-classifier";
import type { SelectedDestination } from "../quick-capture-submission";

defineProps<{
  destination: SelectedDestination;
  sourceApp: string | null;
  detectedKind: DetectedCaptureKind;
}>();

const emit = defineEmits<{
  openPicker: [];
  dismiss: [];
  dragStart: [];
}>();

const { t } = useI18n();
</script>

<template>
  <header
    class="flex shrink-0 items-center justify-between gap-2 px-4 pt-3 pb-1"
    @mousedown.self="emit('dragStart')"
  >
    <div class="flex min-w-0 items-center gap-1.5" @mousedown.self="emit('dragStart')">
      <button
        type="button"
        data-testid="qc-destination-trigger"
        class="-ml-1.5 inline-flex max-w-[300px] items-center gap-1.5 rounded-md px-1.5 py-1 text-caption font-medium text-fg-secondary transition-colors duration-150 ease-standard hover:bg-surface-control-hover hover:text-fg-primary"
        @click="emit('openPicker')"
      >
        <Inbox v-if="destination.isInbox" class="size-3.5 shrink-0 text-fg-tertiary" />
        <Folder v-else class="size-3.5 shrink-0 text-fg-tertiary" />
        <span class="truncate">
          {{ destination.spaceTitle }}
          <template v-if="destination.sectionTitle">
            <span class="mx-0.5 text-fg-tertiary">/</span>
            {{ destination.sectionTitle }}
          </template>
        </span>
        <ChevronDown class="size-3 shrink-0 text-fg-tertiary opacity-70" />
      </button>

      <span
        v-if="sourceApp"
        class="truncate text-caption-sm text-fg-tertiary"
        @mousedown="emit('dragStart')"
      >
        · {{ t("quickCapture.context.fromApp", { app: sourceApp }) }}
      </span>
    </div>

    <div class="flex shrink-0 items-center gap-1.5">
      <span
        v-if="detectedKind !== 'note'"
        class="inline-flex items-center gap-1 rounded-full bg-surface-accent-subtle px-2 py-0.5 text-caption-sm font-medium text-fg-accent"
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
        class="rounded-md px-1.5 py-0.5 font-mono text-[10px] text-fg-tertiary transition-colors duration-150 ease-standard hover:bg-surface-control-hover hover:text-fg-secondary"
        @click="emit('dismiss')"
      >
        Esc
      </button>
    </div>
  </header>
</template>
