<script setup lang="ts">
import { Hash } from "@lucide/vue";
import { computed, nextTick, onMounted, ref, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { StagedPublishAsset } from "../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiKnovumAiIcon from "../../../../shared/ui/UiKnovumAiIcon.vue";
import { getPlatformSpec } from "../destinations/catalog";
import { measurePlatformTextLength } from "../destinations/destination-spec";
import type { PublishConstraintIssue } from "../destinations/validation";
import type { PlatformDraftState } from "../draft-state";
import { PUBLISH_CONSTRAINT_LABEL_KEYS } from "../publish-labels";
import SpacePublishCardDeck from "./SpacePublishCardDeck.vue";
import SpacePublishMediaStage from "./SpacePublishMediaStage.vue";
import SpacePublishThreadEditor from "./SpacePublishThreadEditor.vue";

const props = defineProps<{
  draft: PlatformDraftState;
  assets: readonly StagedPublishAsset[];
  issues: readonly PublishConstraintIssue[];
  stagingCards: boolean;
  pickingMedia: boolean;
  generating: boolean;
}>();

const emit = defineEmits<{
  autoSplitThread: [];
  stageCards: [];
  pickMedia: [];
  removeAsset: [assetId: string];
  openCards: [];
  aiAdapt: [];
}>();

const { t } = useI18n();
const tagInput = ref("");
const issuesExpanded = ref(false);
const bodyTextarea = useTemplateRef<HTMLTextAreaElement>("bodyTextarea");

const spec = computed(() => getPlatformSpec(props.draft.platformId));
const titleLength = computed(() => props.draft.title.trim().length);
const bodyLength = computed(() => measurePlatformTextLength(props.draft.bodyMarkdown, spec.value));
const primaryIssue = computed(() => props.issues[0]);
const hasErrorIssue = computed(() => props.issues.some((issue) => issue.severity === "error"));
const canAiFix = computed(() =>
  props.issues.some((issue) =>
    ["body-too-long", "title-too-long", "thread-segment-too-long", "unsupported-table-formatting"].includes(
      issue.code,
    ),
  ),
);

function syncTextareaHeight() {
  const el = bodyTextarea.value;
  if (!el) return;
  el.style.height = "auto";
  el.style.height = `${Math.max(260, el.scrollHeight)}px`;
}

onMounted(() => void nextTick(syncTextareaHeight));
watch(
  () => [props.draft.platformId, props.draft.bodyMarkdown],
  () => void nextTick(syncTextareaHeight),
);

function markEdited() {
  props.draft.userEdited = true;
}

function handleBodyInput() {
  markEdited();
  syncTextareaHeight();
}

function addTag() {
  const cleaned = tagInput.value.replace(/^#+/u, "").trim();
  if (!cleaned) return;
  if (!props.draft.tags.includes(cleaned)) {
    props.draft.tags.push(cleaned);
    markEdited();
  }
  tagInput.value = "";
}

function removeTag(tag: string) {
  props.draft.tags = props.draft.tags.filter((item) => item !== tag);
  markEdited();
}
</script>

<template>
  <div class="space-y-6">
    <div
      v-if="primaryIssue"
      class="rounded-panel border border-stroke-divider bg-surface-panel/80 px-3.5 py-2.5 text-caption"
    >
      <div class="flex items-center justify-between gap-2.5">
        <div class="flex min-w-0 flex-1 items-center gap-2">
          <span
            class="size-1.5 shrink-0 rounded-full"
            :class="hasErrorIssue ? 'bg-fg-danger' : 'bg-fg-warning'"
          />
          <span class="min-w-0 truncate text-fg-secondary">
            {{ t(PUBLISH_CONSTRAINT_LABEL_KEYS[primaryIssue.code], primaryIssue.params) }}
          </span>
          <button
            v-if="issues.length > 1"
            type="button"
            class="shrink-0 rounded-full bg-surface-control px-1.5 py-0.5 text-caption-sm text-fg-secondary tabular-nums hover:text-fg-primary"
            @click="issuesExpanded = !issuesExpanded"
          >
            +{{ issues.length - 1 }}
          </button>
        </div>

        <UiButton
          v-if="canAiFix"
          size="sm"
          variant="secondary"
          :disabled="generating"
          class="shrink-0"
          @click="emit('aiAdapt')"
        >
          <UiKnovumAiIcon class="size-3.5 text-fg-accent" />
          <span>{{ t("spaces.publishing.ai.generateCurrent") }}</span>
        </UiButton>
      </div>

      <ul
        v-if="issuesExpanded && issues.length > 1"
        class="mt-2 space-y-1 border-t border-stroke-divider pt-2"
      >
        <li
          v-for="issue in issues.slice(1)"
          :key="issue.id"
          class="flex items-center gap-2 text-caption-sm text-fg-secondary"
        >
          <span
            class="size-1.5 shrink-0 rounded-full"
            :class="issue.severity === 'error' ? 'bg-fg-danger' : 'bg-fg-warning'"
          />
          <span>{{ t(PUBLISH_CONSTRAINT_LABEL_KEYS[issue.code], issue.params) }}</span>
        </li>
      </ul>
    </div>

    <div v-if="spec.supportsTitle" class="flex items-baseline gap-3">
      <input
        v-model="draft.title"
        type="text"
        :aria-label="t('spaces.publishing.composer.titleLabel')"
        class="min-w-0 flex-1 bg-transparent text-[24px] leading-tight font-semibold tracking-title text-fg-primary outline-none placeholder:text-fg-tertiary"
        :placeholder="t('spaces.publishing.composer.titlePlaceholder')"
        @input="markEdited"
      />
      <span
        v-if="spec.maxTitleChars > 0"
        class="shrink-0 text-caption-sm tabular-nums"
        :class="titleLength > spec.maxTitleChars ? 'font-medium text-fg-danger' : 'text-fg-tertiary'"
      >
        {{ titleLength }}/{{ spec.maxTitleChars }}
      </span>
    </div>

    <SpacePublishMediaStage
      :assets="assets"
      :supports-cards="spec.supportsCards"
      :has-card-slides="draft.cardSlides.length > 0"
      :picking-media="pickingMedia"
      @pick-media="emit('pickMedia')"
      @remove-asset="emit('removeAsset', $event)"
      @open-cards="emit('openCards')"
    />

    <SpacePublishCardDeck
      v-if="spec.supportsCards && draft.cardSlides.length > 0"
      :draft="draft"
      :staging="stagingCards"
      @stage-cards="emit('stageCards')"
    />

    <div v-if="spec.supportsSubreddit" class="flex items-center gap-2">
      <input
        v-model="draft.subreddit"
        type="text"
        :aria-label="t('spaces.publishing.composer.subredditLabel')"
        class="h-8 w-48 rounded-md border border-stroke-divider bg-surface-raised px-2.5 text-caption text-fg-primary outline-none focus:border-stroke-focus"
        placeholder="r/LocalLLaMA"
        @input="markEdited"
      />
    </div>

    <SpacePublishThreadEditor
      v-if="spec.supportsThread"
      :draft="draft"
      @auto-split="emit('autoSplitThread')"
    />

    <div v-else class="space-y-2 border-t border-stroke-divider/60 pt-5">
      <textarea
        ref="bodyTextarea"
        v-model="draft.bodyMarkdown"
        :aria-label="t('spaces.publishing.composer.bodyLabel')"
        rows="10"
        class="min-h-64 w-full resize-none overflow-hidden bg-transparent font-sans text-[15px] leading-[1.85] text-fg-primary outline-none placeholder:text-fg-tertiary"
        :placeholder="t('spaces.publishing.composer.bodyPlaceholder')"
        @input="handleBodyInput"
      />
      <div class="flex justify-end">
        <span
          class="text-caption-sm tabular-nums"
          :class="bodyLength > spec.maxBodyChars ? 'font-medium text-fg-danger' : 'text-fg-tertiary'"
        >
          {{ bodyLength.toLocaleString() }} / {{ spec.maxBodyChars.toLocaleString() }}
        </span>
      </div>
    </div>

    <div v-if="spec.supportsDigest" class="space-y-1.5 rounded-panel bg-surface-muted/60 px-3.5 py-3">
      <label class="block text-caption-sm font-medium text-fg-tertiary">
        {{ t("spaces.publishing.composer.digestLabel") }}
      </label>
      <textarea
        v-model="draft.digest"
        rows="2"
        :aria-label="t('spaces.publishing.composer.digestLabel')"
        class="w-full resize-none bg-transparent text-caption leading-relaxed text-fg-secondary outline-none placeholder:text-fg-tertiary"
        :placeholder="t('spaces.publishing.composer.digestPlaceholder')"
        @input="markEdited"
      />
    </div>

    <div
      v-if="spec.maxTags > 0"
      class="flex flex-wrap items-center gap-1.5 border-t border-stroke-divider/60 pt-4"
    >
      <Hash class="size-3.5 shrink-0 text-fg-tertiary" :stroke-width="1.55" />
      <span
        v-for="tag in draft.tags"
        :key="tag"
        class="inline-flex items-center gap-1 rounded-full bg-surface-control px-2.5 py-0.5 text-caption-sm font-medium text-fg-primary"
      >
        <span>#{{ tag }}</span>
        <button
          type="button"
          class="text-fg-tertiary hover:text-fg-danger"
          :aria-label="t('common.remove')"
          @click="removeTag(tag)"
        >
          ×
        </button>
      </span>
      <input
        v-model="tagInput"
        type="text"
        :aria-label="t('spaces.publishing.composer.tagsLabel')"
        class="h-7 min-w-32 flex-1 bg-transparent px-1 text-caption text-fg-primary outline-none placeholder:text-fg-tertiary"
        :placeholder="t('spaces.publishing.composer.tagPlaceholder')"
        @keydown.enter.prevent="addTag"
      />
      <span class="shrink-0 text-caption-sm text-fg-tertiary tabular-nums">
        {{ draft.tags.length }}/{{ spec.maxTags }}
      </span>
    </div>
  </div>
</template>
