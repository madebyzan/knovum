<script setup lang="ts">
import { ArrowUpRight } from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { knowledgeLocationLabel } from "../../../model/knowledge/location-label";
import type { GroundedCitation } from "../../../model/knowledge/schema/grounded-citation";
import type { CitationPreviewState } from "./use-citation-hover";

const props = defineProps<{ state?: CitationPreviewState | undefined }>();
const emit = defineEmits<{
  open: [citation: GroundedCitation];
  previewEnter: [];
  previewLeave: [];
}>();
const { t } = useI18n();

const citation = computed(() => props.state?.citation);
const locationLabel = computed(() =>
  citation.value ? knowledgeLocationLabel(citation.value.locator) : undefined,
);
const isCurrent = computed(() => citation.value?.state === "current");

function handleOpen() {
  if (globalThis.getSelection()?.toString().trim()) return;
  if (citation.value) emit("open", citation.value);
}
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition-opacity duration-100 ease-out"
      enter-from-class="opacity-0"
      leave-active-class="transition-opacity duration-100 ease-in"
      leave-to-class="opacity-0"
    >
      <div
        v-if="state && citation"
        role="tooltip"
        data-citation-preview
        :style="state.style"
        class="fixed z-50 w-76 cursor-pointer overflow-hidden rounded-panel border border-stroke-strong material-overlay p-2.5 shadow-popover select-none"
        @pointerenter="emit('previewEnter')"
        @pointerleave="emit('previewLeave')"
        @click="handleOpen"
      >
        <div class="flex min-w-0 items-center gap-1.5">
          <span
            class="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-sm px-1 text-caption-sm font-medium tabular-nums"
            :class="
              isCurrent
                ? 'bg-surface-accent-subtle text-fg-accent'
                : 'bg-surface-warning-subtle text-fg-warning'
            "
          >
            {{ citation.index }}
          </span>
          <span class="min-w-0 flex-1 truncate text-caption font-medium text-fg-primary">
            {{ citation.nodeTitle }}
          </span>
          <ArrowUpRight
            class="size-3.5 shrink-0"
            :class="isCurrent ? 'text-fg-tertiary' : 'text-fg-warning'"
            :stroke-width="1.75"
            aria-hidden="true"
          />
        </div>
        <div v-if="locationLabel" class="mt-1 flex min-w-0">
          <span
            class="max-w-full truncate rounded-sm bg-surface-control px-1.5 py-0.5 font-mono text-caption-sm text-fg-secondary tabular-nums"
          >
            {{ locationLabel }}
          </span>
        </div>
        <p
          class="mt-1.5 line-clamp-4 text-caption leading-relaxed wrap-break-word text-fg-secondary select-text"
        >
          {{ citation.quote }}
        </p>
        <p v-if="!isCurrent" class="mt-1.5 text-caption-sm text-fg-warning">
          {{ t("spaces.conversation.evidence.stale") }}
        </p>
      </div>
    </Transition>
  </Teleport>
</template>
