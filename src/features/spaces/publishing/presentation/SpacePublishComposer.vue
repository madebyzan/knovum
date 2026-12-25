<script setup lang="ts">
import { ChevronDown } from "@lucide/vue";
import { computed, nextTick, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { PublishThreadSegment } from "../../../../shared/contracts/generated/spaces/PublishThreadSegment";
import type { StagedPublishAsset } from "../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import type { VisualCardAspectId, VisualCardTemplateId } from "../cards/card-templates";
import { getPlatformSpec } from "../destinations/catalog";
import { measurePlatformTextLength } from "../destinations/destination-spec";
import type { PlatformDraftState } from "../draft-state";
import type { ParsedCardSlideDraft } from "../formatting/thread-splitter";
import SpacePublishCardDeck from "./SpacePublishCardDeck.vue";
import SpacePublishMarkdownToolbar from "./SpacePublishMarkdownToolbar.vue";
import SpacePublishMediaStage from "./SpacePublishMediaStage.vue";
import SpacePublishTagInput from "./SpacePublishTagInput.vue";
import SpacePublishThreadEditor from "./SpacePublishThreadEditor.vue";

const props = defineProps<{
  draft: PlatformDraftState;
  assets: readonly StagedPublishAsset[];
  pickingMedia: boolean;
  renderingCards: boolean;
}>();

const activeCardSlideIndex = defineModel<number>("activeCardSlideIndex", { required: true });
const focusedThreadIndex = defineModel<number>("focusedThreadIndex", { required: true });

const emit = defineEmits<{
  updateField: [patch: Partial<PlatformDraftState>];
  addTag: [tag: string];
  removeTag: [tag: string];
  pickMedia: [];
  removeAsset: [assetId: string];
  renderCards: [];
}>();

const { t } = useI18n();
const bodyTextareaRef = ref<HTMLTextAreaElement | null>(null);
const subMode = ref<"prose" | "cards">("prose");
const extrasOpen = ref(false);

const spec = computed(() => getPlatformSpec(props.draft.platformId));
const titleLength = computed(() => props.draft.title.trim().length);
const digestLength = computed(() => props.draft.digest.trim().length);
const bodyLength = computed(() => measurePlatformTextLength(props.draft.bodyMarkdown, spec.value));

const isMediaFirst = computed(() => props.draft.platformId === "xiaohongshu" || props.draft.platformId === "youtube");
const showMarkdownAssist = computed(() => !spec.value.supportsThread && (spec.value.richFormat === "markdown" || spec.value.richFormat === "inline_html"));
const hasOptionalMeta = computed(() => spec.value.supportsDigest || spec.value.maxTags > 0);
const hasFilledMeta = computed(() => props.draft.digest.trim().length > 0 || props.draft.tags.length > 0);
const showExtras = computed(() => extrasOpen.value || hasFilledMeta.value);
const showLinkedInFoldHint = computed(() => props.draft.platformId === "linkedin" && bodyLength.value > 210);

const mediaSectionLabel = computed(() => {
  const id = props.draft.platformId;
  if (id === "youtube") return t("spaces.publishing.media.youtubeThumbnail");
  if (id === "wechat_official" || id === "zhihu" || id === "juejin" || id === "csdn") {
    return t("spaces.publishing.media.coverAndImages");
  }
  if (id === "xiaohongshu") return t("spaces.publishing.media.noteImages");
  if (id === "x") return t("spaces.publishing.media.firstTweetMedia");
  return t("spaces.publishing.media.attachments");
});

const mediaRatioHint = computed(() => {
  const ratios = spec.value.recommendedRatios.slice(0, 2).join(" / ");
  return ratios ? t("spaces.publishing.media.recommendedRatio", { ratios }) : "";
});

function syncTextareaHeight() {
  const el = bodyTextareaRef.value;
  if (!el) return;
  el.style.height = "auto";
  el.style.height = `${Math.max(220, el.scrollHeight)}px`;
}

watch(
  () => props.draft.platformId,
  () => {
    subMode.value = "prose";
    extrasOpen.value = false;
    void nextTick(syncTextareaHeight);
  },
);
watch(() => props.draft.bodyMarkdown, () => void nextTick(syncTextareaHeight), { immediate: true });
watch(subMode, (mode) => {
  if (mode === "prose") void nextTick(syncTextareaHeight);
});

function updateSegments(threadItems: PublishThreadSegment[]) {
  emit("updateField", { threadItems, bodyMarkdown: threadItems.map((s) => s.text).join("\n\n") });
}
</script>

<template>
  <div class="mx-auto w-full max-w-2xl space-y-5">
    <div v-if="spec.supportsCards" class="flex items-center gap-5 border-b border-stroke-divider text-caption">
      <button
        type="button"
        class="relative pb-2 transition-colors duration-120"
        :class="subMode === 'prose' ? 'font-medium text-fg-primary' : 'text-fg-tertiary hover:text-fg-secondary'"
        @click="subMode = 'prose'"
      >
        {{ t("spaces.publishing.composer.proseTab") }}
        <span v-if="subMode === 'prose'" class="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-fg-primary" />
      </button>
      <button
        type="button"
        class="relative pb-2 transition-colors duration-120"
        :class="subMode === 'cards' ? 'font-medium text-fg-primary' : 'text-fg-tertiary hover:text-fg-secondary'"
        @click="subMode = 'cards'"
      >
        {{ t("spaces.publishing.composer.cardsTab") }}
        <span v-if="draft.cardSlides.length > 0" class="ml-1 text-caption-sm text-fg-tertiary tabular-nums">
          {{ draft.cardSlides.length }}
        </span>
        <span v-if="subMode === 'cards'" class="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-fg-primary" />
      </button>
    </div>

    <Transition name="composer-mode" mode="out-in">
      <SpacePublishCardDeck
        v-if="spec.supportsCards && subMode === 'cards'"
        key="cards"
        v-model:active-index="activeCardSlideIndex"
        :slides="draft.cardSlides"
        :template-id="draft.cardTemplateId"
        :aspect="draft.cardAspect"
        :recommended-ratios="spec.recommendedRatios"
        :title="draft.title"
        :body-markdown="draft.bodyMarkdown"
        :rendering="renderingCards"
        @update-slides="(cardSlides: ParsedCardSlideDraft[]) => emit('updateField', { cardSlides })"
        @update-template="(cardTemplateId: VisualCardTemplateId) => emit('updateField', { cardTemplateId })"
        @update-aspect="(cardAspect: VisualCardAspectId) => emit('updateField', { cardAspect })"
        @render-all="emit('renderCards')"
      />

      <div v-else key="prose" class="flex flex-col gap-5">
        <div v-if="spec.supportsTitle" class="flex items-baseline gap-3">
          <input
            :value="draft.title"
            type="text"
            class="min-w-0 flex-1 bg-transparent text-display font-semibold tracking-tight text-fg-primary placeholder:text-fg-tertiary/65 focus:outline-none"
            :placeholder="t('spaces.publishing.composer.titlePlaceholder')"
            @input="emit('updateField', { title: ($event.target as HTMLInputElement).value })"
          />
          <span
            v-if="spec.maxTitleChars > 0 && titleLength >= spec.maxTitleChars * 0.8"
            class="shrink-0 text-caption-sm tabular-nums transition-colors duration-120"
            :class="titleLength > spec.maxTitleChars ? 'font-medium text-fg-danger' : 'text-fg-warning'"
          >
            {{ titleLength }}/{{ spec.maxTitleChars }}
          </span>
        </div>

        <div v-if="spec.supportsSubreddit" class="flex items-center gap-2">
          <div
            class="inline-flex h-8 w-64 items-center overflow-hidden rounded-lg border border-stroke-divider bg-surface-muted/60 focus-within:border-stroke-focus/70"
          >
            <span class="px-2.5 text-caption font-semibold text-fg-secondary select-none">r/</span>
            <input
              :value="draft.subreddit.replace(/^r\//iu, '')"
              type="text"
              class="h-full min-w-0 flex-1 bg-transparent pr-2.5 text-caption text-fg-primary placeholder:text-fg-tertiary focus:outline-none"
              :placeholder="t('spaces.publishing.composer.subredditPlaceholder')"
              @input="emit('updateField', { subreddit: ($event.target as HTMLInputElement).value.replace(/^r\//iu, '') })"
            />
          </div>
        </div>

        <SpacePublishThreadEditor
          v-if="spec.supportsThread"
          :platform-id="draft.platformId"
          :segments="draft.threadItems"
          :body-markdown="draft.bodyMarkdown"
          :focused-index="focusedThreadIndex"
          @update-segments="updateSegments"
          @focus-segment="focusedThreadIndex = $event"
        />

        <div v-else class="relative space-y-2 border-t border-stroke-divider/50 pt-4">
          <SpacePublishMarkdownToolbar
            v-if="showMarkdownAssist"
            :textarea-el="bodyTextareaRef"
            :model-value="draft.bodyMarkdown"
            @update:model-value="emit('updateField', { bodyMarkdown: $event })"
          />

          <textarea
            ref="bodyTextareaRef"
            :value="draft.bodyMarkdown"
            class="min-h-56 w-full resize-none bg-transparent text-body-lg leading-[1.8] text-fg-primary placeholder:text-fg-tertiary/70 focus:outline-none"
            :placeholder="t('spaces.publishing.composer.bodyPlaceholder')"
            @input="emit('updateField', { bodyMarkdown: ($event.target as HTMLTextAreaElement).value })"
          />

          <div class="flex items-center justify-between gap-2 text-caption-sm text-fg-tertiary">
            <span v-if="showLinkedInFoldHint">{{ t("spaces.publishing.composer.linkedinFoldHint") }}</span>
            <span v-else-if="showMarkdownAssist" class="opacity-75">行首 / 插入块，划词快捷排版</span>
            <span v-else />
            <span
              class="tabular-nums"
              :class="
                bodyLength > spec.maxBodyChars
                  ? 'font-medium text-fg-danger'
                  : bodyLength >= spec.maxBodyChars * 0.9
                    ? 'text-fg-warning'
                    : ''
              "
            >
              {{ bodyLength.toLocaleString() }} / {{ spec.maxBodyChars.toLocaleString() }}
            </span>
          </div>
        </div>

        <SpacePublishMediaStage
          :class="isMediaFirst ? 'order-first !border-t-0 !pt-0 pb-3 border-b border-stroke-divider/60' : ''"
          :assets="assets"
          :supports-cards="spec.supportsCards"
          :has-card-slides="draft.cardSlides.length > 0"
          :picking-media="pickingMedia"
          :section-label="mediaSectionLabel"
          :ratio-hint="mediaRatioHint"
          :max-images="spec.maxImages"
          :needs-image-hint="draft.platformId === 'xiaohongshu'"
          @pick-media="emit('pickMedia')"
          @remove-asset="emit('removeAsset', $event)"
          @open-cards="subMode = 'cards'"
        />

        <div v-if="hasOptionalMeta" class="space-y-3 border-t border-stroke-divider/50 pt-3">
          <button
            v-if="!hasFilledMeta"
            type="button"
            class="inline-flex items-center gap-1.5 text-caption text-fg-tertiary transition-colors duration-120 hover:text-fg-primary"
            @click="extrasOpen = !extrasOpen"
          >
            <span>摘要与标签</span>
            <ChevronDown
              class="size-3.5 transition-transform duration-150"
              :class="showExtras ? 'rotate-180' : ''"
              :stroke-width="1.7"
            />
          </button>

          <template v-if="showExtras">
            <div
              v-if="spec.supportsDigest"
              class="space-y-1.5 rounded-lg border border-stroke-divider/60 bg-surface-muted/40 px-3.5 py-2.5 focus-within:border-stroke-focus/70"
            >
              <div class="flex items-center justify-between gap-2 text-caption-sm text-fg-tertiary">
                <span>{{ t("spaces.publishing.composer.digest") }}</span>
                <span
                  v-if="spec.maxDigestChars > 0"
                  class="tabular-nums"
                  :class="digestLength > spec.maxDigestChars ? 'font-medium text-fg-warning' : ''"
                >
                  {{ digestLength }}/{{ spec.maxDigestChars }}
                </span>
              </div>
              <textarea
                :value="draft.digest"
                rows="2"
                class="w-full resize-none bg-transparent text-caption leading-relaxed text-fg-primary placeholder:text-fg-tertiary focus:outline-none"
                :placeholder="t('spaces.publishing.composer.digestPlaceholder')"
                @input="emit('updateField', { digest: ($event.target as HTMLTextAreaElement).value })"
              />
            </div>

            <SpacePublishTagInput
              v-if="spec.maxTags > 0"
              :platform-id="draft.platformId"
              :tags="draft.tags"
              :max-tags="spec.maxTags"
              @add-tag="emit('addTag', $event)"
              @remove-tag="emit('removeTag', $event)"
            />
          </template>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.composer-mode-enter-active,
.composer-mode-leave-active {
  transition:
    opacity 150ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 150ms cubic-bezier(0.22, 1, 0.36, 1);
}
.composer-mode-enter-from,
.composer-mode-leave-to {
  opacity: 0;
  transform: translateY(4px);
}
</style>
