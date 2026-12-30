<script setup lang="ts">
import { Check, Copy, LoaderCircle } from "@lucide/vue";
import { useResizeObserver } from "@vueuse/core";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

import CopyButton from "../../../../foundation/desktop/CopyButton.vue";
import type { PublishThreadSegment } from "../../../../shared/contracts/generated/spaces/PublishThreadSegment";
import type { StagedPublishAsset } from "../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiKnovumAiIcon from "../../../../shared/ui/UiKnovumAiIcon.vue";
import { getPlatformSpec } from "../destinations/catalog";
import {
  effectivePlatformLimits,
  isNearCharLimit,
  measurePlatformTextLength,
  resolvePlatformPostText,
  type XAccountTier,
  type XPostFormat,
} from "../destinations/destination-spec";
import type { PlatformDraftState } from "../draft-state";
import type { MediaPickKind } from "../media-staging";
import SpacePublishDigestAndTags from "./SpacePublishDigestAndTags.vue";
import SpacePublishMarkdownToolbar from "./SpacePublishMarkdownToolbar.vue";
import SpacePublishMediaStage from "./SpacePublishMediaStage.vue";
import SpacePublishThreadEditor from "./SpacePublishThreadEditor.vue";
import SpacePublishXControls from "./SpacePublishXControls.vue";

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
  setXTier: [tier: XAccountTier];
  setXFormat: [format: XPostFormat];
}>();

const { t } = useI18n();
const bodyTextareaRef = ref<HTMLTextAreaElement | null>(null);
const spec = computed(() => getPlatformSpec(props.draft.platformId));
const effectiveLimits = computed(() =>
  effectivePlatformLimits(spec.value, {
    tier: props.draft.xAccountTier,
    format: props.draft.xPostFormat,
  }),
);
const titleLength = computed(() => props.draft.title.trim().length);
const bodyLength = computed(() =>
  measurePlatformTextLength(
    resolvePlatformPostText(spec.value, props.draft.bodyMarkdown, props.draft.tags, 0),
    spec.value,
  ),
);
const showMarkdownAssist = computed(
  () =>
    !effectiveLimits.value.supportsThread &&
    (spec.value.richFormat === "markdown" || spec.value.richFormat === "inline_html"),
);
const hasOptionalMeta = computed(() => spec.value.supportsDigest || spec.value.maxTags > 0);
const showLinkedInFoldHint = computed(() => props.draft.platformId === "linkedin" && bodyLength.value > 210);
const showActiveMediaHighlight = computed(
  () => props.draft.platformId === "xiaohongshu" || props.draft.platformId === "instagram",
);
const isThinking = computed(() => props.draft.generationPhase === "thinking");
const isStreaming = computed(() => props.draft.generationPhase === "streaming");
const mediaRatioHint = computed(() => {
  const ratios = spec.value.recommendedRatios.slice(0, 2).join(" / ");
  return ratios ? t("spaces.publishing.media.recommendedRatio", { ratios }) : "";
});
const bodyCounterClass = computed(() =>
  bodyLength.value > effectiveLimits.value.maxBodyChars
    ? "font-medium text-fg-danger"
    : isNearCharLimit(bodyLength.value, effectiveLimits.value.maxBodyChars)
      ? "text-fg-warning"
      : "",
);

let resizeRafId: number | null = null;
function scheduleHeightSync() {
  if (resizeRafId !== null) cancelAnimationFrame(resizeRafId);
  resizeRafId = requestAnimationFrame(() => {
    resizeRafId = null;
    const el = bodyTextareaRef.value;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.max(220, el.scrollHeight)}px`;
  });
}
onBeforeUnmount(() => resizeRafId !== null && cancelAnimationFrame(resizeRafId));
useResizeObserver(() => bodyTextareaRef.value?.parentElement, scheduleHeightSync);
onMounted(scheduleHeightSync);
watch([() => props.draft.platformId, () => props.draft.bodyMarkdown], scheduleHeightSync, {
  immediate: true,
});
const updateSegments = (threadItems: PublishThreadSegment[]) =>
  emit("updateField", { threadItems, bodyMarkdown: threadItems.map((s) => s.text).join("\n\n") });
</script>

<template>
  <div class="mx-auto flex w-full max-w-2xl flex-col gap-5">
    <SpacePublishXControls
      v-if="draft.platformId === 'x'"
      :tier="draft.xAccountTier"
      :format="draft.xPostFormat"
      :disabled="draft.generating"
      @set-tier="emit('setXTier', $event)"
      @set-format="emit('setXFormat', $event)"
    />

    <div v-if="spec.supportsTitle" class="group/title flex items-center gap-2">
      <input
        :value="draft.title"
        type="text"
        :readonly="draft.generating"
        class="min-w-0 flex-1 bg-transparent text-display font-semibold tracking-tight transition-colors duration-200 placeholder:text-fg-tertiary/65 focus:outline-none"
        :class="isThinking ? 'text-fg-tertiary/65' : 'text-fg-primary'"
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
        v-if="titleLength > 0 && !draft.generating"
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
          :readonly="draft.generating"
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
      :platform-id="draft.platformId"
      :x-post-format="draft.xPostFormat"
      :assets="assets"
      :active-image-index="showActiveMediaHighlight ? activeSlideIndex : undefined"
      :picking-media="pickingMedia"
      :media-mode="spec.mediaMode"
      :requires-media="spec.requiresMedia"
      :max-video-covers="spec.maxVideoCovers"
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
      :disabled="draft.generating"
      @update-digest="emit('updateField', { digest: $event })"
      @add-tag="emit('addTag', $event)"
      @remove-tag="emit('removeTag', $event)"
    />

    <Transition name="ai-thinking">
      <div
        v-if="isThinking"
        class="space-y-2 rounded-panel border border-stroke-divider bg-surface-muted/70 px-4 py-3"
      >
        <div class="flex items-center gap-2 text-caption font-medium text-fg-secondary">
          <UiKnovumAiIcon class="size-3.5 shrink-0 animate-pulse text-fg-primary" />
          <span>{{ t("spaces.publishing.ai.thinkingHint") }}</span>
        </div>
        <div class="h-2 w-4/5 animate-pulse rounded-full bg-surface-control" />
        <div class="h-2 w-3/5 animate-pulse rounded-full bg-surface-control" />
      </div>
    </Transition>

    <SpacePublishThreadEditor
      v-if="effectiveLimits.supportsThread"
      class="border-t border-stroke-divider/60 pt-4 transition-colors duration-200"
      :class="isThinking && 'opacity-55 select-none'"
      :inert="isThinking"
      :platform-id="draft.platformId"
      :max-segment-chars="effectiveLimits.maxBodyChars"
      :segments="draft.threadItems"
      :body-markdown="draft.bodyMarkdown"
      :tags="draft.tags"
      :focused-index="focusedThreadIndex"
      :generating="draft.generating"
      :is-streaming="isStreaming"
      @update-segments="updateSegments"
      @focus-segment="focusedThreadIndex = $event"
    />

    <div v-else class="group/body relative space-y-2 border-t border-stroke-divider/60 pt-4">
      <SpacePublishMarkdownToolbar
        v-if="showMarkdownAssist && !draft.generating"
        :textarea-el="bodyTextareaRef"
        :model-value="draft.bodyMarkdown"
        @update:model-value="emit('updateField', { bodyMarkdown: $event })"
      />
      <UiIconButton
        v-if="bodyLength > 0 && !draft.generating"
        size="sm"
        :label="
          bodyCopied ? t('spaces.publishing.delivery.copied') : t('spaces.publishing.delivery.copyFormatted')
        "
        :disabled="bodyCopying"
        shortcut="$mod+Shift+C"
        class="absolute top-3 right-0 z-10 text-fg-tertiary hover:text-fg-primary"
        @click="emit('copyBody')"
      >
        <LoaderCircle v-if="bodyCopying" class="size-3.5 animate-spin" :stroke-width="2" />
        <Check v-else-if="bodyCopied" class="size-3.5 text-fg-success" :stroke-width="2" />
        <Copy v-else class="size-3.5" :stroke-width="1.6" />
      </UiIconButton>
      <textarea
        ref="bodyTextareaRef"
        :value="draft.bodyMarkdown"
        rows="1"
        :readonly="draft.generating"
        class="min-h-56 w-full resize-none overflow-hidden bg-transparent pr-8 text-body-lg leading-[1.8] transition-colors duration-200 placeholder:text-fg-tertiary/70 focus:outline-none"
        :class="isThinking ? 'pointer-events-none text-fg-tertiary/60 select-none' : 'text-fg-primary'"
        :placeholder="t('spaces.publishing.composer.bodyPlaceholder')"
        @input="emit('updateField', { bodyMarkdown: ($event.target as HTMLTextAreaElement).value })"
      />
      <div class="flex items-center justify-between gap-2 text-caption-sm text-fg-tertiary">
        <span v-if="isStreaming" class="inline-flex items-center gap-1.5 font-medium text-fg-secondary">
          <span class="size-1.5 animate-pulse rounded-full bg-fg-primary" />
          <span>{{ t("spaces.publishing.ai.writing") }}</span>
        </span>
        <span v-else-if="showLinkedInFoldHint">{{ t("spaces.publishing.composer.linkedinFoldHint") }}</span>
        <span v-else-if="showMarkdownAssist" class="opacity-75">{{
          t("spaces.publishing.composer.markdownAssistHint")
        }}</span>
        <span v-else />
        <span class="tabular-nums" :class="bodyCounterClass">
          {{ bodyLength.toLocaleString() }} / {{ effectiveLimits.maxBodyChars.toLocaleString() }}
        </span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ai-thinking-enter-active,
.ai-thinking-leave-active {
  transition:
    opacity 160ms var(--ease-standard),
    transform 160ms var(--ease-standard);
}
.ai-thinking-enter-from,
.ai-thinking-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}
</style>
