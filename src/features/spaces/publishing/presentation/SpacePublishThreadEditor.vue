<script setup lang="ts">
import { Plus, Scissors, Trash2 } from "@lucide/vue";
import { useI18n } from "vue-i18n";

import UiButton from "../../../../shared/ui/UiButton.vue";
import { getPlatformSpec } from "../destinations/catalog";
import { measurePlatformTextLength } from "../destinations/destination-spec";
import type { PlatformDraftState } from "../draft-state";

const props = defineProps<{
  draft: PlatformDraftState;
}>();

const focusedIndex = defineModel<number>("focusedIndex", { default: 0 });

const emit = defineEmits<{
  autoSplit: [];
}>();

const { t } = useI18n();
const spec = getPlatformSpec("x");
const RING_RADIUS = 7;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function addSegment() {
  props.draft.threadItems.push({
    id: `seg-${Date.now()}`,
    text: "",
    assetIds: [],
  });
  props.draft.userEdited = true;
  focusedIndex.value = props.draft.threadItems.length - 1;
}

function removeSegment(index: number) {
  if (props.draft.threadItems.length <= 1) return;
  props.draft.threadItems.splice(index, 1);
  props.draft.userEdited = true;
  focusedIndex.value = Math.min(index, props.draft.threadItems.length - 1);
}

function segmentLength(text: string): number {
  return measurePlatformTextLength(text, spec);
}

function ringDashOffset(length: number): number {
  const ratio = Math.min(1, length / spec.maxBodyChars);
  return RING_CIRCUMFERENCE * (1 - ratio);
}

function ringStrokeClass(length: number): string {
  if (length > spec.maxBodyChars) return "text-fg-danger";
  if (length >= spec.maxBodyChars - 20) return "text-fg-warning";
  return "text-fg-accent";
}
</script>

<template>
  <section class="space-y-4">
    <div class="flex items-center justify-between border-b border-stroke-divider pb-2.5">
      <span class="text-caption font-medium text-fg-secondary tabular-nums">
        {{ t("spaces.publishing.thread.title") }} · {{ draft.threadItems.length }}
      </span>
      <div class="flex items-center gap-1.5">
        <UiButton size="sm" variant="ghost" @click="emit('autoSplit')">
          <Scissors class="size-3.5" :stroke-width="1.55" />
          <span>{{ t("spaces.publishing.thread.autoSplit") }}</span>
        </UiButton>
        <UiButton size="sm" variant="secondary" @click="addSegment">
          <Plus class="size-3.5" :stroke-width="1.55" />
          <span>{{ t("spaces.publishing.thread.addPost") }}</span>
        </UiButton>
      </div>
    </div>

    <TransitionGroup name="thread-list" tag="div" class="space-y-1">
      <div
        v-for="(segment, index) in draft.threadItems"
        :key="segment.id"
        class="group relative flex gap-3.5 rounded-xl px-2 py-2.5 transition-colors duration-150"
        :class="focusedIndex === index ? 'bg-surface-muted/75' : 'hover:bg-surface-muted/40'"
        @click="focusedIndex = index"
      >
        <div class="flex flex-col items-center pt-1">
          <span
            class="grid size-6 shrink-0 place-items-center rounded-full text-caption-sm font-semibold tabular-nums transition-colors duration-150"
            :class="
              focusedIndex === index
                ? 'bg-fg-primary text-fg-inverse'
                : 'bg-surface-control text-fg-secondary'
            "
          >
            {{ index + 1 }}
          </span>
          <span
            v-if="index < draft.threadItems.length - 1"
            class="mt-1.5 w-0.5 flex-1 rounded-full bg-stroke-strong/70"
          />
        </div>

        <div class="min-w-0 flex-1 space-y-2">
          <textarea
            v-model="segment.text"
            rows="3"
            class="w-full resize-none bg-transparent text-[15px] leading-[1.7] text-fg-primary outline-none placeholder:text-fg-tertiary"
            :placeholder="t('spaces.publishing.thread.placeholder')"
            @focus="focusedIndex = index"
            @input="draft.userEdited = true"
          />

          <div class="flex items-center justify-between pt-0.5">
            <div class="flex items-center gap-2">
              <svg viewBox="0 0 18 18" class="size-4.5 -rotate-90" aria-hidden="true">
                <circle
                  cx="9"
                  cy="9"
                  :r="RING_RADIUS"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  class="text-stroke-default"
                />
                <circle
                  cx="9"
                  cy="9"
                  :r="RING_RADIUS"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  :stroke-dasharray="RING_CIRCUMFERENCE"
                  :stroke-dashoffset="ringDashOffset(segmentLength(segment.text))"
                  class="transition-all duration-150"
                  :class="ringStrokeClass(segmentLength(segment.text))"
                />
              </svg>
              <span
                class="text-caption-sm tabular-nums"
                :class="
                  segmentLength(segment.text) > spec.maxBodyChars
                    ? 'font-medium text-fg-danger'
                    : segmentLength(segment.text) >= spec.maxBodyChars - 20
                      ? 'font-medium text-fg-warning'
                      : 'text-fg-tertiary'
                "
              >
                {{ segmentLength(segment.text) }} / {{ spec.maxBodyChars }}
              </span>
            </div>

            <button
              v-if="draft.threadItems.length > 1"
              type="button"
              class="rounded-md p-1 text-fg-tertiary opacity-0 transition-all duration-120 group-hover:opacity-100 hover:bg-surface-danger-subtle hover:text-fg-danger"
              :aria-label="t('common.remove')"
              @click.stop="removeSegment(index)"
            >
              <Trash2 class="size-3.5" :stroke-width="1.55" />
            </button>
          </div>
        </div>
      </div>
    </TransitionGroup>
  </section>
</template>

<style scoped>
.thread-list-enter-active,
.thread-list-leave-active {
  transition: all 180ms var(--ease-standard);
}
.thread-list-enter-from,
.thread-list-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}
</style>
