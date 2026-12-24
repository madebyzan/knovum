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

const emit = defineEmits<{
  autoSplit: [];
}>();

const { t } = useI18n();
const spec = getPlatformSpec("x");

function addSegment() {
  props.draft.threadItems.push({
    id: `seg-${Date.now()}`,
    text: "",
    assetIds: [],
  });
  props.draft.userEdited = true;
}

function removeSegment(index: number) {
  if (props.draft.threadItems.length <= 1) return;
  props.draft.threadItems.splice(index, 1);
  props.draft.userEdited = true;
}

function segmentLength(text: string): number {
  return measurePlatformTextLength(text, spec);
}
</script>

<template>
  <section class="space-y-3">
    <div class="flex items-center justify-between">
      <span class="text-caption font-semibold text-fg-secondary tabular-nums">
        {{ t("spaces.publishing.thread.title") }} · {{ draft.threadItems.length }}
      </span>
      <div class="flex items-center gap-1.5">
        <UiButton size="sm" variant="ghost" @click="emit('autoSplit')">
          <Scissors class="size-3.5" />
          <span>{{ t("spaces.publishing.thread.autoSplit") }}</span>
        </UiButton>
        <UiButton size="sm" variant="secondary" @click="addSegment">
          <Plus class="size-3.5" />
          <span>{{ t("spaces.publishing.thread.addPost") }}</span>
        </UiButton>
      </div>
    </div>

    <div class="space-y-2.5">
      <div v-for="(segment, index) in draft.threadItems" :key="segment.id" class="relative flex gap-3">
        <div class="flex flex-col items-center pt-2">
          <span
            class="grid size-6 shrink-0 place-items-center rounded-full bg-surface-control text-caption-sm font-semibold text-fg-primary tabular-nums"
          >
            {{ index + 1 }}
          </span>
          <span
            v-if="index < draft.threadItems.length - 1"
            class="mt-1 w-0.5 flex-1 rounded-full bg-stroke-divider"
          />
        </div>

        <div class="min-w-0 flex-1 rounded-panel border border-stroke-divider bg-surface-panel p-2.5">
          <textarea
            v-model="segment.text"
            rows="3"
            class="w-full resize-y bg-transparent text-body leading-relaxed text-fg-primary outline-none placeholder:text-fg-tertiary"
            :placeholder="t('spaces.publishing.thread.placeholder')"
            @input="draft.userEdited = true"
          />
          <div class="mt-1 flex items-center justify-between border-t border-stroke-divider pt-1.5">
            <span
              class="text-caption-sm tabular-nums"
              :class="
                segmentLength(segment.text) > spec.maxBodyChars
                  ? 'font-medium text-fg-danger'
                  : 'text-fg-tertiary'
              "
            >
              {{ segmentLength(segment.text) }} / {{ spec.maxBodyChars }}
            </span>
            <button
              v-if="draft.threadItems.length > 1"
              type="button"
              class="rounded p-0.5 text-fg-tertiary hover:bg-surface-danger-subtle hover:text-fg-danger"
              :aria-label="t('common.remove')"
              @click="removeSegment(index)"
            >
              <Trash2 class="size-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
