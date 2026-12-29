<script setup lang="ts">
import { Check, Copy, Loader2 } from "@lucide/vue";
import { useResizeObserver } from "@vueuse/core";
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import CopyButton from "../../../../foundation/desktop/CopyButton.vue";
import type { PublishThreadSegment } from "../../../../shared/contracts/generated/spaces/PublishThreadSegment";
import type { StagedPublishAsset } from "../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import { getPlatformSpec } from "../destinations/catalog";
import { measurePlatformTextLength } from "../destinations/destination-spec";
import type { PlatformDraftState } from "../draft-state";
import type { MediaPickKind } from "../media-staging";
import SpacePublishDigestAndTags from "./SpacePublishDigestAndTags.vue";
import SpacePublishMarkdownToolbar from "./SpacePublishMarkdownToolbar.vue";
import SpacePublishMediaStage from "./SpacePublishMediaStage.vue";
import SpacePublishThreadEditor from "./SpacePublishThreadEditor.vue";

const props = defineProps<{
  draft: PlatformDraftState;
  assets: readonly StagedPublishAsset[];
  pickingMedia: boolean;
  bodyCopied?: boolean;
  bodyCopying?: boolean;
}>();

const activeSlideIndex = defineModel<number>("activeSlideIndex", { required: true });
const focusedThreadIndex = defineModel<number>("focusedThreadIndex", { required: true });

const emit = defineEmits<{
  updateField: [patch: Partial<PlatformDraftState>];
  addTag: [tag: string];
  removeTag: [tag: string];
  pickMedia: [kind: MediaPickKind];
  removeAsset: [assetId: string];
  reorderAsset: [fromAssetId: string, toAssetId: string];
  copyBody: [];
}>();

const { t } = useI18n();
const bodyTextareaRef = ref<HTMLTextAreaElement | null>(null);

const spec = computed(() => getPlatformSpec(props.draft.platformId));
const titleLength = computed(() => props.draft.title.trim().length);
const bodyLength = computed(() => measurePlatformTextLength(props.draft.bodyMarkdown, spec.value));
const showMarkdownAssist = computed(
  () =>
    !spec.value.supportsThread &&
    (spec.value.richFormat === "markdown" || spec.value.richFormat === "inline_html"),
);
const hasOptionalMeta = computed(() => spec.value.supportsDigest || spec.value.maxTags > 0);
const showLinkedInFoldHint = computed(() => props.draft.platformId === "linkedin" && bodyLength.value > 210);
const showActiveMediaHighlight = computed(
  () => props.draft.platformId === "xiaohongshu" || props.draft.platformId === "instagram",
);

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
  el.style.height = "0px";
  el.style.height = `${Math.max(220, el.scrollHeight)}px`;
}

const scheduleHeightSync = () =>
  void nextTick(() => {
    syncTextareaHeight();
    requestAnimationFrame(syncTextareaHeight);
  });

useResizeObserver(() => bodyTextareaRef.value?.parentElement, syncTextareaHeight);
onMounted(scheduleHeightSync);

watch(() => props.draft.platformId, scheduleHeightSync);
watch(() => props.draft.bodyMarkdown, scheduleHeightSync, { immediate: true });

function updateSegments(threadItems: PublishThreadSegment[]) {
  emit("updateField", { threadItems, bodyMarkdown: threadItems.map((s) => s.text).join("\n\n") });
}
</script>

<template>
  <div class="mx-auto flex w-full max-w-2xl flex-col gap-5">
    <div v-if="spec.supportsTitle" class="group/title flex items-center gap-2">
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
      <CopyButton
        v-if="titleLength > 0"
        :text="draft.title"
        class="invisible shrink-0 text-fg-tertiary group-focus-within/title:visible group-hover/title:visible hover:text-fg-primary"
      />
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
          @input="
            emit('updateField', {
              subreddit: ($event.target as HTMLInputElement).value.replace(/^r\//iu, ''),
            })
          "
        />
      </div>
    </div>

    <SpacePublishMediaStage
      :assets="assets"
      :active-image-index="showActiveMediaHighlight ? activeSlideIndex : undefined"
      :picking-media="pickingMedia"
      :media-mode="spec.mediaMode"
      :requires-media="spec.requiresMedia"
      :max-video-covers="spec.maxVideoCovers"
      :section-label="mediaSectionLabel"
      :ratio-hint="mediaRatioHint"
      :max-images="spec.maxImages"
      @pick-media="emit('pickMedia', $event)"
      @remove-asset="emit('removeAsset', $event)"
      @reorder-asset="(fromId, toId) => emit('reorderAsset', fromId, toId)"
      @select-image="activeSlideIndex = $event"
    />

    <SpacePublishDigestAndTags
      v-if="hasOptionalMeta"
      :platform-id="draft.platformId"
      :supports-digest="spec.supportsDigest"
      :max-digest-chars="spec.maxDigestChars"
      :max-tags="spec.maxTags"
      :digest="draft.digest"
      :tags="draft.tags"
      @update-digest="emit('updateField', { digest: $event })"
      @add-tag="emit('addTag', $event)"
      @remove-tag="emit('removeTag', $event)"
    />

    <SpacePublishThreadEditor
      v-if="spec.supportsThread"
      class="border-t border-stroke-divider/60 pt-4"
      :platform-id="draft.platformId"
      :segments="draft.threadItems"
      :body-markdown="draft.bodyMarkdown"
      :focused-index="focusedThreadIndex"
      @update-segments="updateSegments"
      @focus-segment="focusedThreadIndex = $event"
    />

    <div v-else class="group/body relative space-y-2 border-t border-stroke-divider/60 pt-4">
      <SpacePublishMarkdownToolbar
        v-if="showMarkdownAssist"
        :textarea-el="bodyTextareaRef"
        :model-value="draft.bodyMarkdown"
        @update:model-value="emit('updateField', { bodyMarkdown: $event })"
      />
      <UiIconButton
        v-if="bodyLength > 0"
        size="sm"
        :label="
          bodyCopied ? t('spaces.publishing.delivery.copied') : t('spaces.publishing.delivery.copyFormatted')
        "
        :disabled="bodyCopying"
        tooltip
        class="absolute top-3 right-0 z-10 text-fg-tertiary hover:text-fg-primary"
        @click="emit('copyBody')"
      >
        <Loader2 v-if="bodyCopying" class="size-3.5 animate-spin" :stroke-width="2" />
        <Check v-else-if="bodyCopied" class="size-3.5 text-fg-success" :stroke-width="2" />
        <Copy v-else class="size-3.5" :stroke-width="1.65" />
      </UiIconButton>
      <textarea
        ref="bodyTextareaRef"
        :value="draft.bodyMarkdown"
        rows="1"
        class="min-h-56 w-full resize-none overflow-hidden bg-transparent pr-8 text-body-lg leading-[1.8] text-fg-primary placeholder:text-fg-tertiary/70 focus:outline-none"
        :placeholder="t('spaces.publishing.composer.bodyPlaceholder')"
        @input="emit('updateField', { bodyMarkdown: ($event.target as HTMLTextAreaElement).value })"
      />
      <div class="flex items-center justify-between gap-2 text-caption-sm text-fg-tertiary">
        <span v-if="showLinkedInFoldHint">{{ t("spaces.publishing.composer.linkedinFoldHint") }}</span>
        <span v-else-if="showMarkdownAssist" class="opacity-75">{{
          t("spaces.publishing.composer.markdownAssistHint")
        }}</span>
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
  </div>
</template>
