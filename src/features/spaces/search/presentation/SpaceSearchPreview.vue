<script setup lang="ts">
import {
  ChevronLeft,
  ChevronRight,
  CornerDownLeft,
  Group,
  LayoutPanelTop,
  Link2,
  Sparkles,
} from "@lucide/vue";
import { computed, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import UiButton from "../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import { nodeIcon } from "../../canvas/host/presentation/node-icon";
import { highlightedSnippet } from "../highlighted-snippet";
import type { KnowledgeSearchItem, StructureSearchMatch, UnifiedSearchMatch } from "../search-match";
import {
  localizeSearchLocationLabel,
  type SearchDefaultNodePreview,
  type SearchPreviewTarget,
} from "../search-preview-context";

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
}>();

const { t } = useI18n();
const imageFailed = shallowRef(false);

const contentMatch = computed<KnowledgeSearchItem | null>(() =>
  props.preview?.match.kind === "content" ? props.preview.match : null,
);
const structureMatch = computed<StructureSearchMatch | null>(() =>
  props.preview?.match.kind === "structure" ? props.preview.match : null,
);
const activeNodePreview = computed(
  () => props.preview?.nodePreview ?? props.defaultNode?.nodePreview ?? null,
);
const activeImageSrc = computed(() => activeNodePreview.value?.previewImageSrc ?? "");

watch(activeImageSrc, () => {
  imageFailed.value = false;
});

const headerInfo = computed(() => {
  if (contentMatch.value) {
    return {
      icon: nodeIcon(contentMatch.value.nodeKind),
      title: contentMatch.value.nodeTitle,
      subtitle: props.showSpaceTitle ? (contentMatch.value.spaceTitle ?? null) : null,
      primaryBadge: localizeSearchLocationLabel(contentMatch.value, t),
    };
  }
  if (structureMatch.value) {
    const isSection = structureMatch.value.nodeKind === "section";
    return {
      icon: isSection ? LayoutPanelTop : Group,
      title: structureMatch.value.title,
      subtitle: props.showSpaceTitle ? (structureMatch.value.spaceTitle ?? null) : null,
      primaryBadge: isSection ? t("spaces.canvas.kinds.section") : t("spaces.canvas.kinds.group"),
    };
  }
  if (props.defaultNode) {
    return {
      icon: nodeIcon(props.defaultNode.node.data.kind),
      title: props.defaultNode.node.data.title,
      subtitle: props.defaultNode.nodePreview.subtitle,
      primaryBadge: t("spaces.search.find.defaultContentLabel"),
    };
  }
  return null;
});

const snippetSegments = computed(() =>
  contentMatch.value ? highlightedSnippet(contentMatch.value.snippet) : [],
);
const showSnippetBlock = computed(() => {
  const match = contentMatch.value;
  if (!match || snippetSegments.value.length === 0) return false;
  const plain = match.snippet.replaceAll(/[‹›]/g, "").trim();
  return plain.length > 0 && plain !== match.nodeTitle.trim();
});
const showExcerptBlock = computed(() => {
  const excerpt = activeNodePreview.value?.excerpt;
  if (!excerpt) return false;
  if (!contentMatch.value) return true;
  return !showSnippetBlock.value || !contentMatch.value.text.includes(excerpt.slice(0, 60));
});
const footerMeta = computed(() => {
  const nodeMeta = activeNodePreview.value;
  if (nodeMeta?.dimensionsLabel) return nodeMeta.dimensionsLabel;
  if (nodeMeta?.durationLabel) return nodeMeta.durationLabel;
  if (nodeMeta?.subtitle) return nodeMeta.subtitle;
  if (props.showSpaceTitle && props.preview?.match.spaceTitle) return props.preview.match.spaceTitle;
  return "";
});
</script>

<template>
  <aside data-testid="search-preview" class="hidden min-h-0 min-w-0 flex-col bg-surface-muted/25 md:flex">
    <div v-if="headerInfo" class="min-h-0 flex-1 space-y-3 overflow-x-hidden overflow-y-auto p-4">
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
          <component :is="headerInfo.icon" class="size-4" />
        </span>
        <div class="min-w-0 flex-1">
          <h3 class="text-label font-medium break-words text-fg-primary">{{ headerInfo.title }}</h3>
          <p v-if="headerInfo.subtitle" class="mt-0.5 truncate text-caption-sm text-fg-tertiary">
            {{ headerInfo.subtitle }}
          </p>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-1.5">
        <span
          class="inline-flex items-center rounded-md bg-surface-control px-2 py-0.5 text-caption-sm text-fg-secondary"
        >
          {{ headerInfo.primaryBadge }}
        </span>
        <span
          v-if="contentMatch?.matchOrigin === 'semantic'"
          class="inline-flex items-center gap-1 rounded-md bg-surface-accent-subtle px-2 py-0.5 text-caption-sm font-medium text-fg-accent"
        >
          <Sparkles class="size-3" />
          {{ t("spaces.search.preview.semanticMatch") }}
        </span>
        <span
          v-if="preview?.structurePreview"
          class="inline-flex items-center rounded-md bg-surface-control px-2 py-0.5 text-caption-sm text-fg-secondary tabular-nums"
        >
          {{ t("spaces.search.preview.memberCount", { count: preview.structurePreview.memberCount }) }}
        </span>
        <span
          v-if="activeNodePreview?.languageLabel"
          class="inline-flex items-center rounded-md bg-surface-control px-2 py-0.5 font-mono text-caption-sm text-fg-secondary"
        >
          {{ activeNodePreview.languageLabel }}
        </span>
        <span
          v-if="activeNodePreview?.objectTypeLabel"
          class="inline-flex items-center rounded-md bg-surface-control px-2 py-0.5 text-caption-sm text-fg-secondary"
        >
          {{ activeNodePreview.objectTypeLabel }}
        </span>
        <span
          v-if="activeNodePreview && activeNodePreview.relationCount > 0"
          class="inline-flex items-center gap-1 rounded-md bg-surface-control px-2 py-0.5 text-caption-sm text-fg-secondary"
        >
          <Link2 class="size-3 text-fg-tertiary" />
          {{ t("spaces.search.preview.relationsCount", { count: activeNodePreview.relationCount }) }}
        </span>
      </div>

      <div
        v-if="showSnippetBlock"
        class="min-w-0 rounded-lg border border-stroke-divider bg-surface-document p-3 text-caption leading-relaxed [overflow-wrap:anywhere] break-words text-fg-primary"
      >
        <template v-for="(segment, index) in snippetSegments" :key="index">
          <mark
            v-if="segment.match"
            class="rounded-[3px] bg-surface-accent-subtle px-0.5 font-medium text-fg-accent"
          >
            {{ segment.text }}
          </mark>
          <template v-else>{{ segment.text }}</template>
        </template>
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

      <div
        v-if="preview && preview.siblingHits.length > 1"
        data-testid="search-preview-hit-stepper"
        class="flex items-center justify-between rounded-lg border border-stroke-divider bg-surface-document px-2.5 py-1.5"
      >
        <span class="text-caption-sm text-fg-secondary tabular-nums">
          {{
            t("spaces.search.preview.hitProgress", {
              current: activeHitIndex + 1,
              total: preview.siblingHits.length,
            })
          }}
        </span>
        <div class="flex items-center gap-0.5">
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
      </div>
    </div>

    <div v-else class="grid flex-1 place-items-center p-4 text-center text-caption text-fg-tertiary">
      {{ t("spaces.search.preview.empty") }}
    </div>

    <div
      v-if="headerInfo"
      class="flex items-center justify-between gap-2 border-t border-stroke-divider px-4 py-2.5"
    >
      <span class="min-w-0 flex-1 truncate text-caption-sm text-fg-tertiary">{{ footerMeta }}</span>
      <UiButton
        size="sm"
        variant="primary"
        @mousedown.prevent
        @click="
          preview ? emit('open', preview.match) : defaultNode && emit('openDefaultNode', defaultNode.node.id)
        "
      >
        <span>{{ t("spaces.search.preview.openMatch") }}</span>
        <CornerDownLeft class="size-3.5" />
      </UiButton>
    </div>
  </aside>
</template>
