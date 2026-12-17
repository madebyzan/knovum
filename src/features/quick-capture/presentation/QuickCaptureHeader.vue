<script setup lang="ts">
import {
  ArrowRight,
  ChevronDown,
  Code2,
  FileText,
  Folder,
  Image as ImageIcon,
  Inbox,
  Link2,
  Quote,
  X,
} from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { isMac } from "../../../foundation/desktop/host-platform";
import type { DetectedCaptureKind } from "../quick-capture-classifier";
import type { SelectedDestination } from "../quick-capture-submission";
import type { SuggestedDestination } from "../use-quick-capture-intelligence";

const props = defineProps<{
  destination: SelectedDestination;
  sourceApp: string | null;
  detectedKind: DetectedCaptureKind;
  highlighted?: boolean;
  suggestion: SuggestedDestination | null;
  matching: boolean;
}>();

const emit = defineEmits<{
  openPicker: [];
  acceptSuggestion: [];
  dismissSuggestion: [];
  dismiss: [];
  dragStart: [];
}>();

const { t } = useI18n();
const pickerShortcutLabel = isMac() ? "⌘K" : "Ctrl+K";

const KIND_LABEL_KEYS: Readonly<Record<Exclude<DetectedCaptureKind, "note">, string>> = {
  webpage: "quickCapture.kinds.webpage",
  code: "quickCapture.kinds.code",
  selection: "quickCapture.kinds.selection",
  image: "quickCapture.kinds.image",
  file: "quickCapture.kinds.file",
};

const suggestionTooltip = computed(() => {
  const item = props.suggestion;
  if (!item) return undefined;
  const base = t("quickCapture.intelligence.suggestSpace", { space: item.spaceTitle });
  if (!item.reasonTitle) return base;
  return `${base} · ${t("quickCapture.intelligence.matchedReason", { title: item.reasonTitle })}`;
});
</script>

<template>
  <header
    class="flex shrink-0 items-center justify-between gap-2 px-4 pt-3 pb-1.5"
    @mousedown.self="emit('dragStart')"
  >
    <div class="flex h-6 min-w-0 flex-1 items-center gap-1.5" @mousedown.self="emit('dragStart')">
      <button
        type="button"
        data-testid="qc-destination-trigger"
        class="group -ml-1.5 inline-flex h-6 max-w-[180px] shrink-0 items-center gap-1.5 rounded-md px-1.5 text-caption font-medium text-fg-secondary transition-colors duration-150 ease-standard hover:bg-surface-control-hover hover:text-fg-primary active:bg-surface-control-pressed"
        :class="highlighted ? 'qc-dest-pulse' : ''"
        @click="emit('openPicker')"
      >
        <Inbox
          v-if="destination.isInbox"
          :stroke-width="1.65"
          class="size-3.5 shrink-0 text-fg-tertiary transition-colors group-hover:text-fg-secondary"
        />
        <Folder
          v-else
          :stroke-width="1.65"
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
          :stroke-width="1.75"
          class="size-3 shrink-0 text-fg-tertiary opacity-55 transition-opacity duration-150 group-hover:opacity-100"
        />
        <kbd
          class="ml-0.5 hidden rounded bg-surface-muted px-1 py-px font-mono text-[9px] leading-none text-fg-tertiary group-hover:inline-block"
        >
          {{ pickerShortcutLabel }}
        </kbd>
      </button>

      <Transition name="qc-route" mode="out-in">
        <div
          v-if="suggestion"
          :key="`suggest:${suggestion.spaceId}`"
          class="flex min-w-0 items-center gap-1.5"
        >
          <ArrowRight
            :stroke-width="1.75"
            class="size-3 shrink-0 text-fg-tertiary/50"
            aria-hidden="true"
          />
          <div
            class="group inline-flex h-6 min-w-0 max-w-full items-center gap-1 rounded-md bg-surface-accent-subtle/75 pl-2 pr-1 text-caption ring-1 ring-inset ring-stroke-accent/20 transition-colors duration-150 ease-standard hover:bg-surface-accent-subtle hover:ring-stroke-accent/35"
          >
            <button
              type="button"
              data-testid="qc-suggestion-pill"
              :title="suggestionTooltip"
              class="flex min-w-0 items-center gap-1.5 text-left focus-visible:outline-none"
              @click="emit('acceptSuggestion')"
            >
              <span
                class="size-1.5 shrink-0 rounded-full bg-fg-accent"
                :class="matching ? 'animate-pulse' : ''"
                aria-hidden="true"
              />
              <span class="shrink-0 font-medium text-fg-primary">
                {{ suggestion.spaceTitle }}
              </span>
              <span
                v-if="suggestion.reasonTitle"
                class="truncate text-caption-sm text-fg-tertiary"
              >
                · {{ suggestion.reasonTitle }}
              </span>
              <kbd
                class="ml-0.5 shrink-0 font-mono text-[10px] leading-none text-fg-accent/70"
              >
                Tab
              </kbd>
            </button>

            <button
              type="button"
              :aria-label="t('quickCapture.intelligence.dismissSuggestion')"
              class="inline-flex size-4 shrink-0 items-center justify-center rounded text-fg-tertiary/65 transition-colors duration-150 hover:bg-surface-control-hover hover:text-fg-primary active:bg-surface-control-pressed"
              @click.stop="emit('dismissSuggestion')"
            >
              <X :stroke-width="1.8" class="size-2.5" />
            </button>
          </div>
        </div>

        <div
          v-else-if="matching"
          key="matching"
          data-testid="qc-matching-indicator"
          class="flex min-w-0 items-center gap-1.5 text-caption"
          @mousedown="emit('dragStart')"
        >
          <span class="h-3 w-px shrink-0 bg-stroke-default" aria-hidden="true" />
          <span
            class="size-1.5 shrink-0 animate-pulse rounded-full bg-fg-accent/75"
            aria-hidden="true"
          />
          <span class="qc-text-shimmer truncate">
            {{ t("quickCapture.intelligence.matching") }}
          </span>
        </div>

        <div
          v-else-if="sourceApp"
          key="source"
          class="flex min-w-0 items-center gap-1.5"
          @mousedown="emit('dragStart')"
        >
          <span class="h-3 w-px shrink-0 bg-stroke-default" aria-hidden="true" />
          <span class="truncate text-caption text-fg-tertiary">
            {{ t("quickCapture.context.fromApp", { app: sourceApp }) }}
          </span>
        </div>
      </Transition>
    </div>

    <div class="flex shrink-0 items-center gap-1.5">
      <span
        v-if="detectedKind !== 'note'"
        class="inline-flex h-5 items-center gap-1 rounded-full bg-surface-accent-subtle px-2 text-caption-sm font-medium text-fg-accent"
      >
        <Link2 v-if="detectedKind === 'webpage'" :stroke-width="1.75" class="size-3" />
        <Code2 v-else-if="detectedKind === 'code'" :stroke-width="1.75" class="size-3" />
        <Quote v-else-if="detectedKind === 'selection'" :stroke-width="1.75" class="size-3" />
        <ImageIcon v-else-if="detectedKind === 'image'" :stroke-width="1.75" class="size-3" />
        <FileText v-else :stroke-width="1.75" class="size-3" />
        {{ t(KIND_LABEL_KEYS[detectedKind]) }}
      </span>

      <button
        type="button"
        class="inline-flex h-5 items-center rounded px-1.5 font-mono text-[10px] leading-none text-fg-tertiary/70 transition-colors duration-150 ease-standard hover:bg-surface-control-hover hover:text-fg-secondary active:bg-surface-control-pressed"
        @click="emit('dismiss')"
      >
        Esc
      </button>
    </div>
  </header>
</template>
