<script setup lang="ts">
import {
  AudioLines,
  ChevronLeft,
  ChevronRight,
  CornerDownLeft,
  Group,
  LayoutPanelTop,
  Link2,
  Search,
  Sparkles,
} from "@lucide/vue";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { formatDurationMs } from "../../../../foundation/media/format-duration";
import UiBadge from "../../../../shared/ui/UiBadge.vue";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import { nodeIcon } from "../../canvas/host/presentation/node-icon";
import { knowledgeLocationLabel } from "../../model/knowledge/location-label";
import { matchLocatorFor } from "../../model/knowledge/match-locator";
import { highlightedSnippet } from "../highlighted-snippet";
import type { UnifiedSearchMatch } from "../search-match";
import type { DefaultNodePreviewTarget, SearchPreviewTarget } from "../search-preview-context";

const props = defineProps<{
  preview: SearchPreviewTarget | null;
  defaultNode?: DefaultNodePreviewTarget | null | undefined;
  activeHitIndex: number;
  showSpaceTitle?: boolean | undefined;
}>();

const emit = defineEmits<{
  open: [match: UnifiedSearchMatch];
  openDefaultNode: [nodeId: string];
  stepHit: [delta: -1 | 1];
}>();

const { t } = useI18n();

const contentMatch = computed(() => (props.preview?.match.kind === "content" ? props.preview.match : null));
const structureMatch = computed(() =>
  props.preview?.match.kind === "structure" ? props.preview.match : null,
);
const locator = computed(() => (contentMatch.value ? matchLocatorFor(contentMatch.value) : null));
const mediaRangeLabel = computed(() => {
  const loc = locator.value;
  if (loc?.kind !== "media-time-range") return null;
  return `${formatDurationMs(loc.startMs)} – ${formatDurationMs(loc.endMs)}`;
});
const totalHits = computed(() => props.preview?.siblingHits.length ?? 0);
const previewText = computed(() => {
  const match = contentMatch.value;
  if (!match) return "";
  return match.locator.quote?.exact || match.text;
});
const showExtendedExcerpt = computed(() => {
  const match = contentMatch.value;
  if (!match) return false;
  const plainSnippetLength = match.snippet.replaceAll(/[‹›]/g, "").length;
  return previewText.value.length > plainSnippetLength + 24;
});

const activeThumbnail = computed(
  () => props.preview?.nodeContext?.thumbnailSrc || props.defaultNode?.nodeContext.thumbnailSrc || "",
);
const activeTitle = computed(() => {
  if (contentMatch.value) return contentMatch.value.nodeTitle;
  if (structureMatch.value) return structureMatch.value.title;
  return props.defaultNode?.node.data.title ?? "";
});
const activeSubtitle = computed(() => {
  if (props.showSpaceTitle && props.preview?.match.spaceTitle) return props.preview.match.spaceTitle;
  return props.preview?.nodeContext?.subtitle ?? props.defaultNode?.nodeContext.subtitle ?? null;
});
const activeNodeContext = computed(
  () => props.preview?.nodeContext ?? props.defaultNode?.nodeContext ?? null,
);
const hasTarget = computed(() => Boolean(props.preview || props.defaultNode));
const locationCaption = computed(() => {
  if (contentMatch.value) return mediaRangeLabel.value ?? knowledgeLocationLabel(contentMatch.value.locator);
  if (structureMatch.value) {
    return structureMatch.value.nodeKind === "section"
      ? t("spaces.canvas.kinds.section")
      : t("spaces.canvas.kinds.group");
  }
  return t("spaces.search.find.defaultContentLabel");
});

function handleOpen() {
  if (props.preview) {
    emit("open", props.preview.match);
    return;
  }
  if (props.defaultNode) emit("openDefaultNode", props.defaultNode.node.id);
}
</script>

<template>
  <aside data-testid="search-preview-pane" class="hidden min-h-0 flex-col bg-surface-panel/50 md:flex">
    <div v-if="hasTarget" class="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-4">
      <div
        v-if="activeThumbnail"
        class="aspect-video max-h-40 w-full overflow-hidden rounded-lg border border-stroke-divider bg-surface-muted"
      >
        <img :src="activeThumbnail" alt="" class="size-full object-cover" />
      </div>

      <div class="flex items-start gap-3">
        <span
          class="mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg bg-surface-control/80 text-fg-secondary ring-1 ring-stroke-divider ring-inset"
        >
          <LayoutPanelTop v-if="structureMatch?.nodeKind === 'section'" class="size-4" />
          <Group v-else-if="structureMatch" class="size-4" />
          <component :is="nodeIcon(contentMatch.nodeKind)" v-else-if="contentMatch" class="size-4" />
          <component :is="nodeIcon(defaultNode.node.data.kind)" v-else-if="defaultNode" class="size-4" />
        </span>
        <div class="min-w-0 flex-1">
          <p class="line-clamp-2 text-body-lg font-medium text-fg-primary">{{ activeTitle }}</p>
          <p v-if="activeSubtitle" class="mt-0.5 truncate text-caption-sm text-fg-tertiary">
            {{ activeSubtitle }}
          </p>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-1.5">
        <UiBadge v-if="mediaRangeLabel" size="sm" variant="accent" class="gap-1">
          <AudioLines class="size-3" />
          <span>{{ mediaRangeLabel }}</span>
        </UiBadge>
        <UiBadge v-else-if="locationCaption" size="sm" variant="neutral">
          {{ locationCaption }}
        </UiBadge>
        <UiBadge v-if="contentMatch?.matchOrigin === 'semantic'" size="sm" variant="accent" class="gap-1">
          <Sparkles class="size-2.5" />
          <span>{{ t("spaces.search.preview.semanticMatch") }}</span>
        </UiBadge>
        <UiBadge v-if="activeNodeContext?.objectTypeLabel" size="sm" variant="neutral">
          {{ activeNodeContext.objectTypeLabel }}
        </UiBadge>
        <span
          v-if="activeNodeContext && activeNodeContext.relationCount > 0"
          class="inline-flex items-center gap-1 text-caption-sm text-fg-tertiary tabular-nums"
        >
          <Link2 class="size-3" />
          {{ t("spaces.search.preview.relationsCount", { count: activeNodeContext.relationCount }) }}
        </span>
      </div>

      <div
        v-if="contentMatch"
        class="overflow-hidden rounded-lg border border-stroke-divider bg-surface-raised shadow-panel"
      >
        <div
          v-if="totalHits > 1"
          data-testid="search-preview-hit-stepper"
          class="flex items-center justify-between border-b border-stroke-divider bg-surface-muted/60 px-3 py-1.5"
        >
          <span class="text-caption-sm font-medium text-fg-secondary tabular-nums">
            {{
              t("spaces.search.preview.hitProgress", {
                current: activeHitIndex + 1,
                total: totalHits,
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

        <div class="p-3">
          <p class="text-body leading-relaxed whitespace-pre-wrap text-fg-primary">
            <template v-for="(part, index) in highlightedSnippet(contentMatch.snippet)" :key="index">
              <mark
                v-if="part.match"
                class="rounded-[3px] bg-surface-accent-subtle px-0.5 font-medium text-fg-accent"
                >{{ part.text }}</mark
              >
              <template v-else>{{ part.text }}</template>
            </template>
          </p>
          <p
            v-if="showExtendedExcerpt"
            class="mt-2.5 line-clamp-5 border-t border-stroke-divider pt-2.5 text-caption leading-relaxed text-fg-tertiary"
          >
            {{ previewText }}
          </p>
        </div>
      </div>

      <div
        v-else-if="structureMatch && preview?.spatialContext"
        class="space-y-2 rounded-lg border border-stroke-divider bg-surface-raised p-3 shadow-panel"
      >
        <p class="text-caption-sm font-medium text-fg-secondary tabular-nums">
          {{
            t("spaces.search.preview.memberCount", {
              count: preview.spatialContext.memberCount,
            })
          }}
        </p>
        <ul v-if="preview.spatialContext.sampleTitles.length" class="space-y-1.5">
          <li
            v-for="title in preview.spatialContext.sampleTitles"
            :key="title"
            class="flex items-center gap-2 text-caption text-fg-secondary"
          >
            <span class="size-1 shrink-0 rounded-full bg-fg-tertiary/60" />
            <span class="truncate">{{ title }}</span>
          </li>
        </ul>
      </div>
    </div>

    <div v-else class="flex flex-1 flex-col items-center justify-center gap-2.5 p-6 text-center">
      <span class="grid size-10 place-items-center rounded-full bg-surface-control/70 text-fg-tertiary">
        <Search class="size-4" />
      </span>
      <p class="max-w-48 text-caption text-fg-tertiary">{{ t("spaces.search.preview.empty") }}</p>
    </div>

    <div
      v-if="hasTarget"
      class="flex shrink-0 items-center justify-between gap-2 border-t border-stroke-divider bg-surface-panel/80 px-4 py-2.5"
    >
      <span class="truncate text-caption-sm text-fg-tertiary tabular-nums">{{ locationCaption }}</span>
      <UiButton
        size="sm"
        variant="primary"
        class="shrink-0 gap-1.5"
        data-testid="search-preview-open"
        @click="handleOpen"
      >
        <span>{{ t("spaces.search.preview.openMatch") }}</span>
        <CornerDownLeft class="size-3.5" />
      </UiButton>
    </div>
  </aside>
</template>
