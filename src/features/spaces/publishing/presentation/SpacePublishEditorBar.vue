<script setup lang="ts">
import { CircleAlert, Layers, TriangleAlert } from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import type { SocialPostLength } from "../../../../shared/contracts/generated/ai/SocialPostLength";
import type { SocialPostTone } from "../../../../shared/contracts/generated/ai/SocialPostTone";
import type { TaskTarget } from "../../../../shared/contracts/generated/ai/TaskTarget";
import UiKnovumAiIcon from "../../../../shared/ui/UiKnovumAiIcon.vue";
import UiPopover from "../../../../shared/ui/UiPopover.vue";
import type { PublishConstraintIssue } from "../destinations/validation";
import type { PublishGenerationPhase } from "../draft-state";
import { PUBLISH_CONSTRAINT_LABEL_KEYS } from "../publish-labels";
import type { SourceInclusionState } from "../source-inclusion";
import SpacePublishGenerationBar from "./SpacePublishGenerationBar.vue";
import SpacePublishSources from "./SpacePublishSources.vue";

const props = defineProps<{
  sources: readonly SourceInclusionState[];
  issues: readonly PublishConstraintIssue[];
  generating: boolean;
  isAnyGenerating: boolean;
  generationPhase: PublishGenerationPhase;
  batchProgress: { readonly total: number; readonly completed: number; readonly active: boolean };
  selectedCount: number;
  pendingAiCount: number;
  activeAdapted: boolean;
  lastError: string | null;
}>();

const tone = defineModel<SocialPostTone>("tone", { required: true });
const length = defineModel<SocialPostLength>("length", { required: true });
const audience = defineModel<string>("audience", { required: true });
const targetLanguage = defineModel<string>("targetLanguage", { required: true });
const includeCitations = defineModel<boolean>("includeCitations", { required: true });
const customInstruction = defineModel<string>("customInstruction", { required: true });
const aiTarget = defineModel<TaskTarget | undefined>("aiTarget");

const emit = defineEmits<{
  reorderSource: [fromIndex: number, toIndex: number];
  removeSource: [nodeId: string];
  addLinkedSource: [nodeId: string];
  changeSourceInclusion: [];
  generateCurrent: [];
  generatePending: [];
  generateAll: [];
  cancelGeneration: [];
  fixWithAi: [instruction: string];
}>();

const { t } = useI18n();
const sourcesOpen = ref(false);
const issuesOpen = ref(false);

const errorCount = computed(() => props.issues.filter((i) => i.severity === "error").length);
const primaryIssue = computed(() => props.issues[0] ?? null);
const isBatchRunning = computed(() => props.batchProgress.active && props.batchProgress.total > 1);
const batchProgressPercent = computed(() => {
  if (!isBatchRunning.value) return 0;
  return Math.max(12, Math.round((props.batchProgress.completed / props.batchProgress.total) * 100));
});

function formatIssue(issue: PublishConstraintIssue): string {
  return t(PUBLISH_CONSTRAINT_LABEL_KEYS[issue.code], issue.params);
}

function triggerAiFix() {
  issuesOpen.value = false;
  const summary = props.issues.map(formatIssue).join("; ");
  emit("fixWithAi", t("spaces.publishing.validation.fixInstruction", { summary }));
}
</script>

<template>
  <div
    class="relative flex h-10 shrink-0 items-center justify-between gap-2 border-b border-stroke-divider bg-surface-canvas px-6 select-none"
  >
    <div class="flex min-w-0 items-center gap-1.5">
      <UiPopover
        v-model:open="sourcesOpen"
        align="start"
        class="max-h-[min(70vh,28rem)] w-80 overflow-y-auto p-3"
      >
        <template #trigger>
          <button
            type="button"
            class="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-caption-sm font-medium whitespace-nowrap text-fg-secondary transition-colors duration-120 hover:bg-surface-control-hover hover:text-fg-primary"
            :class="sourcesOpen ? 'bg-surface-control text-fg-primary' : ''"
          >
            <Layers class="size-3.5 shrink-0 text-fg-tertiary" :stroke-width="1.6" />
            <span>{{ t("spaces.publishing.sources.title") }}</span>
            <span class="rounded bg-surface-muted px-1 py-px text-caption-sm text-fg-tertiary tabular-nums">
              {{ sources.length }}
            </span>
          </button>
        </template>
        <SpacePublishSources
          :sources="sources"
          @reorder="(from, to) => emit('reorderSource', from, to)"
          @remove="emit('removeSource', $event)"
          @add-linked="emit('addLinkedSource', $event)"
          @change-inclusion="emit('changeSourceInclusion')"
        />
      </UiPopover>

      <template v-if="issues.length > 0">
        <span aria-hidden="true" class="h-3.5 w-px shrink-0 bg-stroke-divider" />
        <UiPopover v-model:open="issuesOpen" align="start" class="w-80 p-3">
          <template #trigger>
            <button
              type="button"
              class="inline-flex h-7 min-w-0 items-center gap-1.5 rounded-md px-2 text-caption-sm whitespace-nowrap transition-colors duration-120 hover:bg-surface-control-hover"
              :class="errorCount > 0 ? 'text-fg-danger' : 'text-fg-warning'"
            >
              <CircleAlert v-if="errorCount > 0" class="size-3.5 shrink-0" :stroke-width="1.7" />
              <TriangleAlert v-else class="size-3.5 shrink-0" :stroke-width="1.6" />
              <span v-if="issues.length === 1 && primaryIssue" class="truncate">
                {{ formatIssue(primaryIssue) }}
              </span>
              <span v-else class="shrink-0 tabular-nums">
                {{ t("spaces.publishing.validation.issueCount", { count: issues.length }) }}
              </span>
            </button>
          </template>

          <div class="space-y-2.5">
            <p class="text-caption font-medium text-fg-primary">
              {{ t("spaces.publishing.validation.title") }}
            </p>
            <ul class="space-y-1.5">
              <li
                v-for="issue in issues"
                :key="issue.id"
                class="flex items-start gap-2 text-caption"
                :class="issue.severity === 'error' ? 'text-fg-danger' : 'text-fg-warning'"
              >
                <CircleAlert
                  v-if="issue.severity === 'error'"
                  class="mt-0.5 size-3.5 shrink-0"
                  :stroke-width="1.6"
                />
                <TriangleAlert v-else class="mt-0.5 size-3.5 shrink-0" :stroke-width="1.6" />
                <span class="leading-snug">{{ formatIssue(issue) }}</span>
              </li>
            </ul>
            <button
              type="button"
              :disabled="generating"
              class="inline-flex h-7 w-full items-center justify-center gap-1.5 rounded-md bg-surface-control text-caption font-medium text-fg-primary transition-colors duration-120 hover:bg-surface-control-hover disabled:opacity-40"
              @click="triggerAiFix"
            >
              <UiKnovumAiIcon class="size-3.5 text-fg-accent" />
              <span>{{ t("spaces.publishing.validation.fixWithAi") }}</span>
            </button>
          </div>
        </UiPopover>
      </template>
    </div>

    <SpacePublishGenerationBar
      v-model:tone="tone"
      v-model:length="length"
      v-model:audience="audience"
      v-model:target-language="targetLanguage"
      v-model:include-citations="includeCitations"
      v-model:custom-instruction="customInstruction"
      v-model:ai-target="aiTarget"
      :is-any-generating="isAnyGenerating"
      :generation-phase="generationPhase"
      :batch-progress="batchProgress"
      :selected-count="selectedCount"
      :pending-ai-count="pendingAiCount"
      :active-adapted="activeAdapted"
      :last-error="lastError"
      @generate-current="emit('generateCurrent')"
      @generate-pending="emit('generatePending')"
      @generate-all="emit('generateAll')"
      @cancel="emit('cancelGeneration')"
    />

    <div
      v-if="isAnyGenerating"
      aria-hidden="true"
      class="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden bg-stroke-divider/60"
    >
      <div
        v-if="isBatchRunning"
        class="h-full bg-fg-accent/80 transition-[width] duration-300 ease-out"
        :style="{ width: `${batchProgressPercent}%` }"
      />
      <div
        v-else
        class="publish-ai-beam h-full w-1/3 rounded-full bg-fg-accent/70"
        :class="generationPhase === 'streaming' && 'is-streaming'"
      />
    </div>
  </div>
</template>

<style scoped>
.publish-ai-beam {
  animation: publish-ai-sweep 1.35s cubic-bezier(0.4, 0, 0.2, 1) infinite;
}
.publish-ai-beam.is-streaming {
  animation-duration: 0.95s;
}
@keyframes publish-ai-sweep {
  0% {
    transform: translateX(-120%);
  }
  100% {
    transform: translateX(340%);
  }
}
@media (prefers-reduced-motion: reduce) {
  .publish-ai-beam {
    width: 100%;
    animation: none;
  }
}
</style>
