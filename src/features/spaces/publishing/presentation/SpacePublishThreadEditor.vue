<script setup lang="ts">
import { Plus, Trash2 } from "@lucide/vue";
import { computed, onBeforeUnmount, onMounted, watch } from "vue";
import { useI18n } from "vue-i18n";

import CopyButton from "../../../../foundation/desktop/CopyButton.vue";
import type { PublishThreadSegment } from "../../../../shared/contracts/generated/spaces/PublishThreadSegment";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import { getPlatformSpec } from "../destinations/catalog";
import {
  isNearCharLimit,
  measurePlatformTextLength,
  resolvePlatformPostText,
} from "../destinations/destination-spec";

const props = defineProps<{
  platformId: SocialPlatformId;
  maxSegmentChars?: number;
  segments: readonly PublishThreadSegment[];
  bodyMarkdown: string;
  tags: readonly string[];
  focusedIndex: number;
  generating?: boolean;
  isStreaming?: boolean;
}>();

const emit = defineEmits<{
  updateSegments: [segments: PublishThreadSegment[]];
  focusSegment: [index: number];
}>();

const { t } = useI18n();
const spec = computed(() => getPlatformSpec(props.platformId));
const maxChars = computed(() => props.maxSegmentChars ?? spec.value.maxBodyChars);
const RING_RADIUS = 8;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

const displaySegments = computed<PublishThreadSegment[]>(() =>
  props.segments.length > 0 ? [...props.segments] : [{ id: "seg-1", text: props.bodyMarkdown, assetIds: [] }],
);

const renderedSegments = computed(() =>
  displaySegments.value.map((seg, idx) => {
    const effectiveText = resolvePlatformPostText(spec.value, seg.text, props.tags, idx);
    const length = measurePlatformTextLength(effectiveText, spec.value);
    const max = Math.max(1, maxChars.value);
    const ringOffset = RING_CIRCUMFERENCE * (1 - Math.min(1, length / max));
    const overLimit = length > max;
    const ringColorClass = overLimit
      ? "text-fg-danger"
      : isNearCharLimit(length, max)
        ? "text-fg-warning"
        : "text-fg-accent";
    return { seg, idx, effectiveText, length, overLimit, ringOffset, ringColorClass };
  }),
);

const textareaById = new Map<string, HTMLTextAreaElement>();
let syncRafId: number | null = null;

function bindSegmentTextarea(id: string, el: unknown) {
  if (el instanceof HTMLTextAreaElement) textareaById.set(id, el);
  else textareaById.delete(id);
}

function syncAllSegmentHeights() {
  syncRafId = null;
  for (const el of textareaById.values()) {
    el.style.height = "0px";
    el.style.height = `${Math.max(68, el.scrollHeight)}px`;
  }
}

function scheduleHeightsSync() {
  if (syncRafId !== null) cancelAnimationFrame(syncRafId);
  syncRafId = requestAnimationFrame(syncAllSegmentHeights);
}

onMounted(scheduleHeightsSync);
onBeforeUnmount(() => {
  if (syncRafId !== null) cancelAnimationFrame(syncRafId);
});
watch(() => displaySegments.value.map((s) => `${s.id}:${s.text.length}`).join("|"), scheduleHeightsSync, {
  immediate: true,
});

function updateText(idx: number, event: Event) {
  const target = event.target as HTMLTextAreaElement;
  target.style.height = "0px";
  target.style.height = `${Math.max(68, target.scrollHeight)}px`;
  const next = displaySegments.value.map((seg, i) => (i === idx ? { ...seg, text: target.value } : seg));
  emit("updateSegments", next);
}

function addSegment() {
  if (props.generating) return;
  const next: PublishThreadSegment[] = [
    ...displaySegments.value,
    { id: `seg-${Date.now()}-${displaySegments.value.length + 1}`, text: "", assetIds: [] },
  ];
  emit("updateSegments", next);
  emit("focusSegment", next.length - 1);
}

function removeSegment(idx: number) {
  if (props.generating || displaySegments.value.length <= 1) return;
  const next = displaySegments.value.filter((_, i) => i !== idx);
  emit("updateSegments", next);
  emit("focusSegment", Math.max(0, idx - 1));
}
</script>

<template>
  <section class="space-y-3">
    <div class="flex items-center justify-between border-b border-stroke-divider pb-2.5">
      <div class="flex items-center gap-2">
        <span class="text-caption font-medium text-fg-primary">
          {{ t("spaces.publishing.thread.title") }}
        </span>
        <span class="text-caption-sm text-fg-tertiary tabular-nums">
          {{ displaySegments.length }} {{ t("spaces.publishing.thread.posts") }}
        </span>
      </div>
      <span
        v-if="isStreaming"
        class="inline-flex items-center gap-1.5 text-caption-sm font-medium text-fg-secondary"
      >
        <span class="size-1.5 animate-pulse rounded-full bg-fg-primary" />
        <span>{{ t("spaces.publishing.ai.writing") }}</span>
      </span>
    </div>

    <TransitionGroup name="thread-item" tag="div" class="space-y-1">
      <div
        v-for="item in renderedSegments"
        :key="item.seg.id"
        class="group relative flex gap-3.5 rounded-xl px-2 py-2.5 transition-colors duration-150"
        :class="focusedIndex === item.idx ? 'bg-surface-muted/55' : 'hover:bg-surface-muted/30'"
        @click="emit('focusSegment', item.idx)"
      >
        <div class="flex w-7 shrink-0 flex-col items-center">
          <div
            class="grid size-7 place-items-center rounded-full text-caption-sm font-semibold tabular-nums transition-colors duration-150"
            :class="
              focusedIndex === item.idx
                ? 'bg-surface-inverse text-fg-inverse'
                : 'bg-surface-control text-fg-secondary'
            "
          >
            {{ item.idx + 1 }}
          </div>
          <div
            v-if="item.idx < renderedSegments.length - 1"
            class="mt-1.5 w-0.5 flex-1 rounded-full bg-stroke-divider"
          />
        </div>

        <div class="min-w-0 flex-1 space-y-2">
          <textarea
            :ref="(el) => bindSegmentTextarea(item.seg.id, el)"
            :value="item.seg.text"
            :readonly="generating"
            rows="2"
            class="w-full resize-none overflow-hidden bg-transparent text-body leading-[1.68] text-fg-primary placeholder:text-fg-tertiary focus:outline-none"
            :placeholder="t('spaces.publishing.thread.segmentPlaceholder')"
            @focus="emit('focusSegment', item.idx)"
            @input="updateText(item.idx, $event)"
          />

          <div class="flex items-center justify-between pt-0.5">
            <div class="flex items-center gap-2">
              <svg class="size-4.5 -rotate-90" viewBox="0 0 20 20" aria-hidden="true">
                <circle
                  cx="10"
                  cy="10"
                  :r="RING_RADIUS"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  class="text-stroke-divider"
                />
                <circle
                  cx="10"
                  cy="10"
                  :r="RING_RADIUS"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  :stroke-dasharray="RING_CIRCUMFERENCE"
                  :stroke-dashoffset="item.ringOffset"
                  class="transition-[stroke-dashoffset,color] duration-150"
                  :class="item.ringColorClass"
                />
              </svg>
              <span
                class="text-caption-sm tabular-nums"
                :class="item.overLimit ? 'font-medium text-fg-danger' : 'text-fg-tertiary'"
              >
                {{ item.length.toLocaleString() }} / {{ maxChars.toLocaleString() }}
              </span>
            </div>

            <div v-if="!generating" class="flex items-center gap-0.5">
              <CopyButton
                v-if="item.seg.text.trim().length > 0"
                :text="item.effectiveText"
                class="invisible size-6 text-fg-tertiary group-focus-within:visible group-hover:visible hover:text-fg-primary"
                @click.stop
              />
              <button
                v-if="renderedSegments.length > 1"
                type="button"
                class="invisible inline-flex size-6 items-center justify-center rounded-md text-fg-tertiary transition-colors duration-100 group-focus-within:visible group-hover:visible hover:bg-surface-control-hover hover:text-fg-danger"
                :aria-label="t('common.remove')"
                @click.stop="removeSegment(item.idx)"
              >
                <Trash2 class="size-3.5" :stroke-width="1.65" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </TransitionGroup>

    <button
      type="button"
      :disabled="generating"
      class="ml-10 inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-caption text-fg-tertiary transition-colors duration-120 hover:bg-surface-control-hover hover:text-fg-primary disabled:pointer-events-none disabled:opacity-40"
      @click="addSegment"
    >
      <Plus class="size-3.5" :stroke-width="1.65" />
      <span>{{ t("spaces.publishing.thread.addPost") }}</span>
    </button>
  </section>
</template>

<style scoped>
.thread-item-enter-active,
.thread-item-leave-active {
  transition:
    opacity 150ms var(--ease-standard),
    transform 150ms var(--ease-standard);
}
.thread-item-enter-from,
.thread-item-leave-to {
  opacity: 0;
  transform: translateY(4px);
}
</style>
