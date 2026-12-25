<script setup lang="ts">
import { AlertCircle, AlertTriangle, Layers, Sparkles } from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

import type { SocialPostLength } from "../../../../shared/contracts/generated/ai/SocialPostLength";
import type { SocialPostTone } from "../../../../shared/contracts/generated/ai/SocialPostTone";
import UiPopover from "../../../../shared/ui/UiPopover.vue";
import type { PublishConstraintIssue } from "../destinations/validation";
import type { SourceInclusionState } from "../draft-state";
import { PUBLISH_CONSTRAINT_LABEL_KEYS } from "../publish-labels";
import SpacePublishGenerationBar from "./SpacePublishGenerationBar.vue";
import SpacePublishSources from "./SpacePublishSources.vue";

const props = defineProps<{
  sources: readonly SourceInclusionState[];
  issues: readonly PublishConstraintIssue[];
  generating: boolean;
  selectedCount: number;
  streamBuffer: string;
  lastError: string | null;
}>();

const tone = defineModel<SocialPostTone>("tone", { required: true });
const length = defineModel<SocialPostLength>("length", { required: true });
const audience = defineModel<string>("audience", { required: true });
const targetLanguage = defineModel<string>("targetLanguage", { required: true });
const includeCitations = defineModel<boolean>("includeCitations", { required: true });
const customInstruction = defineModel<string>("customInstruction", { required: true });

const emit = defineEmits<{
  reorderSource: [fromIndex: number, toIndex: number];
  removeSource: [nodeId: string];
  addLinkedSource: [nodeId: string];
  changeSourceInclusion: [];
  generateCurrent: [];
  generateAll: [];
  cancelGeneration: [];
  fixWithAi: [instruction: string];
}>();

const { t } = useI18n();
const sourcesOpen = ref(false);
const issuesOpen = ref(false);

const errorCount = computed(() => props.issues.filter((i) => i.severity === "error").length);
const primaryIssue = computed(() => props.issues[0] ?? null);

function formatIssue(issue: PublishConstraintIssue): string {
  return t(PUBLISH_CONSTRAINT_LABEL_KEYS[issue.code], issue.params);
}

function triggerAiFix() {
  issuesOpen.value = false;
  const summary = props.issues.map(formatIssue).join("; ");
  emit("fixWithAi", `Fix these platform constraints strictly: ${summary}`);
}
</script>

<template>
  <div class="mx-auto mb-5 flex w-full max-w-2xl items-center justify-between gap-2">
    <div class="flex min-w-0 items-center gap-1.5">
      <UiPopover v-model:open="sourcesOpen" align="start" class="w-80 p-3">
        <template #trigger>
          <button
            type="button"
            class="inline-flex h-7 items-center gap-1.5 rounded-md bg-surface-muted/70 px-2.5 text-caption-sm font-medium text-fg-secondary transition-colors duration-120 hover:bg-surface-control-hover hover:text-fg-primary"
            :class="sourcesOpen ? 'bg-surface-control text-fg-primary' : ''"
          >
            <Layers class="size-3.5 text-fg-tertiary" :stroke-width="1.6" />
            <span>{{ t("spaces.publishing.sources.title") }}</span>
            <span class="text-fg-tertiary tabular-nums">{{ sources.length }}</span>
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

      <UiPopover v-if="issues.length > 0" v-model:open="issuesOpen" align="start" class="w-80 p-3">
        <template #trigger>
          <button
            type="button"
            class="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-caption-sm transition-colors duration-120 hover:bg-surface-control-hover"
            :class="errorCount > 0 ? 'text-fg-danger' : 'text-fg-warning'"
          >
            <AlertCircle v-if="errorCount > 0" class="size-3.5 shrink-0" :stroke-width="1.7" />
            <AlertTriangle v-else class="size-3.5 shrink-0" :stroke-width="1.7" />
            <span v-if="issues.length === 1 && primaryIssue" class="max-w-44 truncate">
              {{ formatIssue(primaryIssue) }}
            </span>
            <span v-else class="tabular-nums">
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
              <AlertCircle
                v-if="issue.severity === 'error'"
                class="mt-0.5 size-3.5 shrink-0"
                :stroke-width="1.7"
              />
              <AlertTriangle v-else class="mt-0.5 size-3.5 shrink-0" :stroke-width="1.7" />
              <span class="leading-snug">{{ formatIssue(issue) }}</span>
            </li>
          </ul>
          <button
            type="button"
            :disabled="generating"
            class="inline-flex h-7 w-full items-center justify-center gap-1.5 rounded-md bg-surface-control text-caption font-medium text-fg-primary transition-colors duration-120 hover:bg-surface-control-hover disabled:opacity-40"
            @click="triggerAiFix"
          >
            <Sparkles class="size-3.5 text-fg-accent" :stroke-width="1.65" />
            <span>{{ t("spaces.publishing.validation.fixWithAi") }}</span>
          </button>
        </div>
      </UiPopover>
    </div>

    <SpacePublishGenerationBar
      v-model:tone="tone"
      v-model:length="length"
      v-model:audience="audience"
      v-model:target-language="targetLanguage"
      v-model:include-citations="includeCitations"
      v-model:custom-instruction="customInstruction"
      :generating="generating"
      :selected-count="selectedCount"
      :stream-buffer="streamBuffer"
      :last-error="lastError"
      @generate-current="emit('generateCurrent')"
      @generate-all="emit('generateAll')"
      @cancel="emit('cancelGeneration')"
    />
  </div>
</template>
