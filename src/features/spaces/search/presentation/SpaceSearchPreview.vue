<script setup lang="ts">
import { ChevronLeft, ChevronRight, CornerDownLeft, Group, LayoutPanelTop, Link2 } from "@lucide/vue";
import { take } from "es-toolkit";
import { computed, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import UiButton from "../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import { nodeIcon } from "../../canvas/host/presentation/node-icon";
import { highlightedSnippet, sanitizeSearchText } from "../highlighted-snippet";
import { searchMatchKey, type ContentSearchMatch, type UnifiedSearchMatch } from "../search-match";
import {
  resolvePreviewBadges,
  resolvePreviewHeader,
  type SearchDefaultNodePreview,
  type SearchPreviewTarget,
} from "../search-preview-context";
import SpaceSearchSnippet from "./SpaceSearchSnippet.vue";

const MAX_PREVIEW_TAGS = 8;

const props = defineProps<{
  preview: SearchPreviewTarget | null;
  defaultNode: SearchDefaultNodePreview | null;
  activeHitIndex: number;
  showSpaceTitle?: boolean | undefined;
}>();

const emit = defineEmits<{
  open: [match: UnifiedSearchMatch];
  openDefaultNode: [nodeId: string];
  stepHit: [delta: -1 | 1];
  searchTag: [tag: string];
}>();

const { t } = useI18n();
const scrollContainer = useTemplateRef<HTMLElement>("scrollContainer");
const imageFailed = shallowRef(false);

const contentMatch = computed<ContentSearchMatch | null>(() =>
  props.preview?.match.kind === "content" ? props.preview.match : null,
);
const activeNodePreview = computed(
  () => props.preview?.nodePreview ?? props.defaultNode?.nodePreview ?? null,
);
const activeImageSrc = computed(() => activeNodePreview.value?.previewImageSrc ?? "");
const visibleTags = computed(() => take(activeNodePreview.value?.tags ?? [], MAX_PREVIEW_TAGS));
const hiddenTagCount = computed(() =>
  Math.max(0, (activeNodePreview.value?.tags.length ?? 0) - visibleTags.value.length),
);
const hasMultipleHits = computed(() => (props.preview?.siblingHits.length ?? 0) > 1);
const scrollResetKey = computed(() => {
  const match = props.preview?.match;
  if (match) return `${searchMatchKey(match)}:${props.activeHitIndex}`;
  return props.defaultNode ? `node:${props.defaultNode.node.id}` : "";
});

watch(activeImageSrc, () => {
  imageFailed.value = false;
});
watch(
  scrollResetKey,
  () => {
    if (scrollContainer.value) scrollContainer.value.scrollTop = 0;
  },
  { flush: "post" },
);

const previewHeader = computed(() =>
  resolvePreviewHeader(props.preview, props.defaultNode, {
    showSpaceTitle: Boolean(props.showSpaceTitle),
    translate: t,
  }),
);
const previewHeaderIcon = computed(() => {
  const kind = previewHeader.value?.iconKind;
  if (!kind) return null;
  return kind === "section" ? LayoutPanelTop : kind === "group" ? Group : nodeIcon(kind);
});
const neutralBadges = computed(() =>
  resolvePreviewBadges(previewHeader.value, props.preview, activeNodePreview.value, t),
);
const snippetSegments = computed(() =>
  contentMatch.value ? highlightedSnippet(contentMatch.value.snippet) : [],
);
const showSnippetBlock = computed(() => {
  const match = contentMatch.value;
  if (!match || snippetSegments.value.length === 0) return false;
  const plain = snippetSegments.value
    .map((segment) => segment.text)
    .join("")
    .trim();
  return plain.length > 0 && plain !== match.nodeTitle.trim();
});
const showExcerptBlock = computed(() => {
  const excerpt = activeNodePreview.value?.excerpt;
  if (!excerpt) return false;
  if (!contentMatch.value || !showSnippetBlock.value) return true;
  const normalizedHead = sanitizeSearchText(excerpt).slice(0, 60);
  return !normalizedHead || !sanitizeSearchText(contentMatch.value.text).includes(normalizedHead);
});
const footerMeta = computed(() => {
  const nodeMeta = activeNodePreview.value;
  return (
    nodeMeta?.dimensionsLabel ||
    nodeMeta?.durationLabel ||
    nodeMeta?.subtitle ||
    (props.showSpaceTitle ? props.preview?.match.spaceTitle : "") ||
    ""
  );
});
const hitProgressLabel = computed(() =>
  props.preview
    ? t("spaces.search.preview.hitProgress", {
        current: props.activeHitIndex + 1,
        total: props.preview.siblingHits.length,
      })
    : "",
);

function handleOpen() {
  if (props.preview) emit("open", props.preview.match);
  else if (props.defaultNode) emit("openDefaultNode", props.defaultNode.node.id);
}
</script>

<template>
  <aside data-testid="search-preview" class="hidden min-h-0 min-w-0 flex-col bg-surface-muted/25 md:flex">
    <div
      v-if="previewHeader"
      ref="scrollContainer"
      data-testid="search-preview-scroll"
      class="min-h-0 flex-1 space-y-3 overflow-x-hidden overflow-y-auto p-4"
    >
      <div
        v-if="activeImageSrc && !imageFailed"
        data-testid="search-preview-image-frame"
        class="flex max-h-56 w-full items-center justify-center overflow-hidden rounded-lg border border-stroke-divider bg-surface-muted/75 p-1.5"
      >
        <img
          :src="activeImageSrc"
          alt=""
          class="max-h-52 max-w-full rounded-[5px] object-contain"
          @error="imageFailed = true"
        />
      </div>

      <div class="flex min-w-0 items-start gap-2.5">
        <span
          class="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-surface-control text-fg-secondary ring-1 ring-stroke-divider ring-inset"
        >
          <component :is="previewHeaderIcon" class="size-4" />
        </span>
        <div class="min-w-0 flex-1">
          <h3 class="text-label font-medium break-words text-fg-primary">{{ previewHeader.title }}</h3>
          <p v-if="previewHeader.subtitle" class="mt-0.5 truncate text-caption-sm text-fg-tertiary">
            {{ previewHeader.subtitle }}
          </p>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-1.5">
        <span
          v-for="badge in neutralBadges"
          :key="badge.label"
          class="inline-flex items-center rounded-md bg-surface-control px-2 py-0.5 text-caption-sm text-fg-secondary tabular-nums"
          :class="badge.mono ? 'font-mono' : ''"
        >
          {{ badge.label }}
        </span>
        <span
          v-if="contentMatch?.matchOrigin === 'semantic'"
          class="inline-flex items-center rounded-md bg-surface-accent-subtle px-2 py-0.5 text-caption-sm font-medium text-fg-accent"
        >
          {{ t("spaces.search.preview.semanticMatch") }}
        </span>
        <span
          v-if="activeNodePreview && activeNodePreview.relationCount > 0"
          class="inline-flex items-center gap-1 rounded-md bg-surface-control px-2 py-0.5 text-caption-sm text-fg-secondary"
        >
          <Link2 class="size-3 text-fg-tertiary" />
          {{ t("spaces.search.preview.relationsCount", { count: activeNodePreview.relationCount }) }}
        </span>
      </div>

      <div v-if="visibleTags.length > 0" data-testid="search-preview-tags" class="flex flex-wrap gap-1.5">
        <button
          v-for="tag in visibleTags"
          :key="tag"
          type="button"
          data-testid="search-preview-tag"
          class="inline-flex max-w-full items-center truncate rounded-md bg-surface-control px-2 py-0.5 text-caption-sm text-fg-secondary transition-colors duration-100 hover:bg-surface-control-hover hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus"
          @mousedown.prevent
          @click="emit('searchTag', tag)"
        >
          {{ tag }}
        </button>
        <span
          v-if="hiddenTagCount > 0"
          data-testid="search-preview-tags-overflow"
          class="inline-flex items-center rounded-md px-1.5 py-0.5 text-caption-sm text-fg-tertiary tabular-nums"
        >
          +{{ hiddenTagCount }}
        </span>
      </div>

      <div
        v-if="showSnippetBlock"
        class="min-w-0 rounded-lg border border-stroke-divider bg-surface-document p-3 text-caption leading-relaxed [overflow-wrap:anywhere] break-words text-fg-primary"
      >
        <SpaceSearchSnippet :segments="snippetSegments" />
      </div>

      <div
        v-if="showExcerptBlock && activeNodePreview?.excerpt"
        class="min-w-0 rounded-lg border border-stroke-divider bg-surface-document p-3 text-caption leading-relaxed [overflow-wrap:anywhere] break-words whitespace-pre-wrap text-fg-secondary"
        :class="activeNodePreview.isCodeExcerpt ? 'font-mono' : ''"
      >
        {{ activeNodePreview.excerpt }}
      </div>

      <ul
        v-if="preview?.structurePreview && preview.structurePreview.sampleTitles.length > 0"
        class="space-y-1 rounded-lg border border-stroke-divider bg-surface-document p-2.5"
      >
        <li
          v-for="(title, index) in preview.structurePreview.sampleTitles"
          :key="index"
          class="truncate text-caption text-fg-secondary"
        >
          {{ title }}
        </li>
      </ul>
    </div>

    <div v-else class="grid flex-1 place-items-center p-4 text-center text-caption text-fg-tertiary">
      {{ t("spaces.search.preview.empty") }}
    </div>

    <div
      v-if="previewHeader"
      data-testid="search-preview-action-bar"
      class="flex items-center justify-between gap-2 border-t border-stroke-divider px-4 py-2.5"
    >
      <div
        v-if="hasMultipleHits && preview"
        data-testid="search-preview-hit-stepper"
        :aria-label="hitProgressLabel"
        :title="hitProgressLabel"
        class="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-stroke-divider bg-surface-document p-0.5"
      >
        <UiIconButton
          size="sm"
          variant="ghost"
          :label="t('spaces.search.preview.previousHit')"
          data-testid="search-preview-prev-hit"
          @mousedown.prevent
          @click="emit('stepHit', -1)"
        >
          <ChevronLeft class="size-3.5" />
        </UiIconButton>
        <span class="px-1.5 text-caption-sm font-medium text-fg-secondary tabular-nums">
          {{ activeHitIndex + 1 }} / {{ preview.siblingHits.length }}
        </span>
        <UiIconButton
          size="sm"
          variant="ghost"
          :label="t('spaces.search.preview.nextHit')"
          data-testid="search-preview-next-hit"
          @mousedown.prevent
          @click="emit('stepHit', 1)"
        >
          <ChevronRight class="size-3.5" />
        </UiIconButton>
      </div>
      <span v-else class="min-w-0 flex-1 truncate text-caption-sm text-fg-tertiary">{{ footerMeta }}</span>

      <UiButton size="sm" variant="primary" @mousedown.prevent @click="handleOpen">
        <span>{{ t("spaces.search.preview.openMatch") }}</span>
        <CornerDownLeft class="size-3.5" />
      </UiButton>
    </div>
  </aside>
</template>
