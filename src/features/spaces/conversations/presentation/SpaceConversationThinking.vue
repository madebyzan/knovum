<script setup lang="ts">
import { ChevronRight } from "@lucide/vue";
import { computed, nextTick, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import ReasoningTraceIcon from "../../../../shared/ui/icons/ReasoningTraceIcon.vue";
import SpaceConversationShimmerText from "./SpaceConversationShimmerText.vue";

const props = defineProps<{
  text: string;
  /** The run is currently thinking right here (no visible text or tool call has followed yet). */
  active: boolean;
  /** Elapsed thinking duration in milliseconds, once this reasoning phase has settled. */
  durationMs?: number | undefined;
}>();

const { t } = useI18n();
// null follows automatic lifecycle: compact live preview while active, collapsed when settled.
// Clicking explicitly pins open or closed until the user toggles again.
const userExpanded = shallowRef<boolean | null>(null);
const hasOverflow = shallowRef(false);
const previewRef = useTemplateRef<HTMLElement>("previewRef");
let pinnedToBottom = true;

const showFull = computed(() => userExpanded.value === true);
const showLivePreview = computed(() => props.active && userExpanded.value === null);
const bodyVisible = computed(() => showFull.value || showLivePreview.value);
const durationSeconds = computed(() =>
  props.durationMs !== undefined ? Math.round(props.durationMs / 1000) : 0,
);

const settledLabel = computed(() => {
  const seconds = durationSeconds.value;
  if (seconds >= 60) {
    return t("spaces.conversation.activity.thoughtForMinutes", {
      minutes: Math.floor(seconds / 60),
      seconds: seconds % 60,
    });
  }
  return seconds >= 1
    ? t("spaces.conversation.activity.thoughtFor", { seconds })
    : t("spaces.conversation.activity.thought");
});

const collapsedPreview = computed(() => {
  const firstLine = props.text
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .find(Boolean);
  if (!firstLine) return "";
  return firstLine
    .replace(/^(?:#{1,6}|>|\d+[.)]|[-*+])\s+/u, "")
    .replace(/[*_`]+/gu, "")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, 160);
});

function toggle() {
  userExpanded.value = !bodyVisible.value;
}

function handleScroll() {
  const el = previewRef.value;
  if (!el) return;
  hasOverflow.value = el.scrollTop > 2 && el.scrollHeight > el.clientHeight;
  pinnedToBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 28;
}

watch(
  () => props.active,
  (isActive) => {
    if (isActive) pinnedToBottom = true;
  },
);

watch(
  () => props.text,
  async () => {
    if (!showLivePreview.value) return;
    await nextTick();
    const el = previewRef.value;
    if (!el) return;
    if (pinnedToBottom) el.scrollTop = el.scrollHeight;
    hasOverflow.value = el.scrollTop > 2 && el.scrollHeight > el.clientHeight;
  },
  { immediate: true },
);
</script>

<template>
  <div
    class="flex w-full min-w-0 flex-col text-caption text-fg-secondary"
    data-testid="conversation-thinking"
  >
    <button
      type="button"
      class="group/think -mx-1.5 flex min-w-0 cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-left transition-colors select-none hover:bg-surface-control/55 hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus"
      :aria-expanded="bodyVisible"
      @click="toggle"
    >
      <template v-if="active">
        <SpaceConversationShimmerText indicator class="shrink-0">
          {{ $t("spaces.conversation.activity.thinking") }}
        </SpaceConversationShimmerText>
        <span class="flex-1" />
      </template>
      <template v-else>
        <ReasoningTraceIcon
          class="size-3.5 shrink-0 text-fg-tertiary/80 transition-colors group-hover/think:text-fg-secondary"
          :stroke-width="1.65"
        />
        <span
          class="shrink-0 text-fg-tertiary tabular-nums transition-colors group-hover/think:text-fg-secondary"
        >
          {{ settledLabel }}
        </span>
        <span
          v-if="!bodyVisible && collapsedPreview"
          data-testid="conversation-thinking-preview"
          class="min-w-0 flex-1 truncate text-fg-tertiary/70 transition-colors group-hover/think:text-fg-tertiary"
        >
          {{ collapsedPreview }}
        </span>
        <span v-else class="flex-1" />
      </template>
      <ChevronRight
        class="size-3.5 shrink-0 text-fg-tertiary opacity-40 transition-[opacity,transform] duration-150 group-hover/think:opacity-100"
        :class="bodyVisible && 'rotate-90 opacity-100'"
      />
    </button>
    <div
      v-if="bodyVisible"
      ref="previewRef"
      class="mt-1 mb-1.5 ml-1.5 overflow-y-auto overscroll-contain border-l border-stroke-divider/70 pl-3 text-caption leading-relaxed wrap-break-word whitespace-pre-wrap text-fg-tertiary select-text"
      :class="[!showFull && 'max-h-24', showLivePreview && hasOverflow && 'thinking-live-fade']"
      @scroll.passive="handleScroll"
    >
      {{ text.trim() }}
    </div>
  </div>
</template>

<style scoped>
.thinking-live-fade {
  mask-image: linear-gradient(180deg, transparent 0%, #000 22%, #000 100%);
  -webkit-mask-image: linear-gradient(180deg, transparent 0%, #000 22%, #000 100%);
}
</style>
