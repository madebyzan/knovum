<script setup lang="ts">
import { Hash, X } from "@lucide/vue";
import { computed, nextTick, onMounted, ref, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { StagedPublishAsset } from "../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { getPlatformSpec } from "../destinations/catalog";
import { measurePlatformTextLength } from "../destinations/destination-spec";
import type { PlatformDraftState } from "../draft-state";
import SpacePublishCardDeck from "./SpacePublishCardDeck.vue";
import SpacePublishMarkdownToolbar, {
  formatMarkdownSelection,
  type MarkdownFormatAction,
} from "./SpacePublishMarkdownToolbar.vue";
import SpacePublishMediaStage from "./SpacePublishMediaStage.vue";
import SpacePublishThreadEditor from "./SpacePublishThreadEditor.vue";

const props = defineProps<{
  draft: PlatformDraftState;
  assets: readonly StagedPublishAsset[];
  stagingCards: boolean;
  pickingMedia: boolean;
}>();

const activeCardSlideIndex = defineModel<number>("activeCardSlideIndex", { default: 0 });
const focusedThreadIndex = defineModel<number>("focusedThreadIndex", { default: 0 });

const emit = defineEmits<{
  autoSplitThread: [];
  stageCards: [];
  pickMedia: [];
  removeAsset: [assetId: string];
  openCards: [];
}>();

const { t } = useI18n();
const tagInput = ref("");
const subMode = ref<"body" | "cards">("body");
const bodyTextarea = useTemplateRef<HTMLTextAreaElement>("bodyTextarea");

const spec = computed(() => getPlatformSpec(props.draft.platformId));
const titleLength = computed(() => props.draft.title.trim().length);
const bodyLength = computed(() => measurePlatformTextLength(props.draft.bodyMarkdown, spec.value));
const showMarkdownToolbar = computed(
  () => !spec.value.supportsThread && spec.value.richFormat !== "plain_text",
);
const showThemePicker = computed(
  () => props.draft.platformId === "wechat_official" || spec.value.richFormat === "html",
);

function syncTextareaHeight() {
  const el = bodyTextarea.value;
  if (!el) return;
  el.style.height = "auto";
  el.style.height = `${Math.max(280, el.scrollHeight)}px`;
}

onMounted(() => void nextTick(syncTextareaHeight));
watch(
  () => props.draft.platformId,
  () => {
    subMode.value = "body";
    void nextTick(syncTextareaHeight);
  },
);
watch(
  () => [props.draft.bodyMarkdown, subMode.value],
  () => void nextTick(syncTextareaHeight),
);

function markEdited() {
  props.draft.userEdited = true;
}

function handleBodyInput() {
  markEdited();
  syncTextareaHeight();
}

function openCardsTab() {
  if (props.draft.cardSlides.length === 0) emit("openCards");
  subMode.value = "cards";
}

function applyMarkdownFormat(action: MarkdownFormatAction) {
  const el = bodyTextarea.value;
  if (!el) return;
  const { nextValue, selStart, selEnd } = formatMarkdownSelection(
    props.draft.bodyMarkdown,
    el.selectionStart,
    el.selectionEnd,
    action,
  );
  props.draft.bodyMarkdown = nextValue;
  markEdited();
  void nextTick(() => {
    syncTextareaHeight();
    el.focus();
    el.setSelectionRange(selStart, selEnd);
  });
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

function handleTagBackspace() {
  if (tagInput.value.length === 0 && props.draft.tags.length > 0) {
    props.draft.tags.pop();
    markEdited();
  }
}

function removeTag(tag: string) {
  props.draft.tags = props.draft.tags.filter((item) => item !== tag);
  markEdited();
}
</script>

<template>
  <div class="space-y-6">
    <div v-if="spec.supportsTitle" class="flex items-baseline gap-3">
      <input
        v-model="draft.title"
        type="text"
        :aria-label="t('spaces.publishing.composer.titleLabel')"
        class="min-w-0 flex-1 bg-transparent text-[24px] leading-tight font-semibold tracking-title text-fg-primary outline-none placeholder:text-fg-tertiary/75"
        :placeholder="t('spaces.publishing.composer.titlePlaceholder')"
        @input="markEdited"
      />
      <span
        v-if="spec.maxTitleChars > 0"
        class="shrink-0 text-caption-sm tabular-nums transition-colors"
        :class="titleLength > spec.maxTitleChars ? 'font-medium text-fg-danger' : 'text-fg-tertiary'"
      >
        {{ titleLength }}/{{ spec.maxTitleChars }}
      </span>
    </div>

    <div v-if="spec.supportsCards" class="flex items-center gap-5 border-b border-stroke-divider" role="tablist">
      <button
        type="button"
        role="tab"
        :aria-selected="subMode === 'body'"
        class="relative pb-2.5 text-caption font-medium transition-colors duration-150"
        :class="subMode === 'body' ? 'text-fg-primary' : 'text-fg-tertiary hover:text-fg-secondary'"
        @click="subMode = 'body'"
      >
        {{ t("spaces.publishing.composer.modeBody") }}
        <span v-if="subMode === 'body'" class="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-fg-primary" />
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="subMode === 'cards'"
        class="relative inline-flex items-center gap-1.5 pb-2.5 text-caption font-medium transition-colors duration-150"
        :class="subMode === 'cards' ? 'text-fg-primary' : 'text-fg-tertiary hover:text-fg-secondary'"
        @click="openCardsTab"
      >
        <span>{{ t("spaces.publishing.composer.modeCards") }}</span>
        <span v-if="draft.cardSlides.length > 0" class="text-caption-sm text-fg-tertiary tabular-nums">
          {{ draft.cardSlides.length }}
        </span>
        <span v-if="subMode === 'cards'" class="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-fg-primary" />
      </button>
    </div>

    <div v-if="spec.supportsSubreddit" class="flex items-center gap-2">
      <input
        v-model="draft.subreddit"
        type="text"
        :aria-label="t('spaces.publishing.composer.subredditLabel')"
        class="h-8 w-52 rounded-md border border-stroke-divider bg-surface-raised px-2.5 text-caption text-fg-primary outline-none transition-colors focus:border-stroke-focus"
        placeholder="r/LocalLLaMA"
        @input="markEdited"
      />
    </div>

    <Transition name="pane-fade" mode="out-in">
      <SpacePublishCardDeck
        v-if="spec.supportsCards && subMode === 'cards'"
        key="cards"
        v-model:active-slide-index="activeCardSlideIndex"
        :draft="draft"
        :staging="stagingCards"
        @stage-cards="emit('stageCards')"
      />

      <SpacePublishThreadEditor
        v-else-if="spec.supportsThread"
        key="thread"
        v-model:focused-index="focusedThreadIndex"
        :draft="draft"
        @auto-split="emit('autoSplitThread')"
      />

      <div key="body" v-else class="space-y-4">
        <SpacePublishMarkdownToolbar
          v-if="showMarkdownToolbar"
          v-model:theme-id="draft.themeId"
          :show-theme-picker="showThemePicker"
          @format="applyMarkdownFormat"
        />

        <textarea
          ref="bodyTextarea"
          v-model="draft.bodyMarkdown"
          :aria-label="t('spaces.publishing.composer.bodyLabel')"
          rows="10"
          class="min-h-72 w-full resize-none overflow-hidden bg-transparent font-sans text-[15px] leading-[1.85] text-fg-primary outline-none placeholder:text-fg-tertiary/75"
          :placeholder="t('spaces.publishing.composer.bodyPlaceholder')"
          @input="handleBodyInput"
        />

        <div class="flex items-center justify-between gap-2 pt-1">
          <SpacePublishMediaStage
            :assets="assets"
            :supports-cards="spec.supportsCards"
            :has-card-slides="draft.cardSlides.length > 0"
            :picking-media="pickingMedia"
            @pick-media="emit('pickMedia')"
            @remove-asset="emit('removeAsset', $event)"
            @open-cards="openCardsTab"
          />
          <span
            class="shrink-0 text-caption-sm tabular-nums"
            :class="bodyLength > spec.maxBodyChars ? 'font-medium text-fg-danger' : 'text-fg-tertiary'"
          >
            {{ bodyLength.toLocaleString() }} / {{ spec.maxBodyChars.toLocaleString() }}
          </span>
        </div>
      </div>
    </Transition>

    <div v-if="spec.supportsDigest" class="space-y-1.5 rounded-panel bg-surface-muted/65 px-3.5 py-3">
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

    <div v-if="spec.maxTags > 0" class="flex flex-wrap items-center gap-1.5 border-t border-stroke-divider pt-4">
      <Hash class="size-3.5 shrink-0 text-fg-tertiary" :stroke-width="1.55" />
      <span
        v-for="tag in draft.tags"
        :key="tag"
        class="inline-flex items-center gap-1 rounded-md bg-surface-control px-2 py-0.5 text-caption-sm font-medium text-fg-primary transition-colors hover:bg-surface-control-hover"
      >
        <span>#{{ tag }}</span>
        <button
          type="button"
          class="text-fg-tertiary transition-colors hover:text-fg-danger"
          :aria-label="t('common.remove')"
          @click="removeTag(tag)"
        >
          <X class="size-3" :stroke-width="1.8" />
        </button>
      </span>
      <input
        v-model="tagInput"
        type="text"
        :aria-label="t('spaces.publishing.composer.tagsLabel')"
        class="h-7 min-w-32 flex-1 bg-transparent px-1 text-caption text-fg-primary outline-none placeholder:text-fg-tertiary"
        :placeholder="t('spaces.publishing.composer.tagPlaceholder')"
        @keydown.enter.prevent="addTag"
        @keydown.backspace="handleTagBackspace"
      />
      <span class="shrink-0 text-caption-sm text-fg-tertiary tabular-nums">
        {{ draft.tags.length }}/{{ spec.maxTags }}
      </span>
    </div>
  </div>
</template>

<style scoped>
.pane-fade-enter-active,
.pane-fade-leave-active {
  transition: opacity 150ms var(--ease-standard), transform 150ms var(--ease-standard);
}
.pane-fade-enter-from {
  opacity: 0;
  transform: translateY(4px);
}
.pane-fade-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}
</style>
