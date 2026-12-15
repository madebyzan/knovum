<script setup lang="ts">
import {
  AudioLines,
  ChevronLeft,
  ChevronRight,
  CornerDownLeft,
  Group,
  LayoutPanelTop,
  Link2,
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
import type { SearchPreviewTarget } from "../search-preview-context";

const props = defineProps<{
  preview: SearchPreviewTarget | null;
  activeHitIndex: number;
  showSpaceTitle?: boolean | undefined;
}>();

const emit = defineEmits<{
  open: [match: UnifiedSearchMatch];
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
</script>

<template>
  <aside
    data-testid="search-preview-pane"
    class="hidden flex-col justify-between bg-surface-panel/50 p-3.5 md:flex"
  >
    <div v-if="preview" class="min-h-0 flex-1 space-y-3 overflow-y-auto">
      <div
        v-if="preview.nodeContext?.thumbnailSrc"
        class="overflow-hidden rounded-md border border-stroke-divider bg-surface-muted"
      >
        <img :src="preview.nodeContext.thumbnailSrc" alt="" class="max-h-36 w-full object-cover" />
      </div>

      <div class="flex items-start gap-2.5">
        <span
          class="mt-0.5 grid size-8 shrink-0 place-items-center rounded-md bg-surface-control text-fg-secondary"
        >
          <LayoutPanelTop v-if="structureMatch?.nodeKind === 'section'" class="size-4" />
          <Group v-else-if="structureMatch" class="size-4" />
          <component :is="nodeIcon(contentMatch.nodeKind)" v-else-if="contentMatch" class="size-4" />
        </span>
        <div class="min-w-0 flex-1">
          <p class="truncate text-label font-medium text-fg-primary">
            {{ contentMatch ? contentMatch.nodeTitle : structureMatch?.title }}
          </p>
          <p
            v-if="showSpaceTitle && preview.match.spaceTitle"
            class="mt-0.5 truncate text-caption-sm text-fg-tertiary"
          >
            {{ preview.match.spaceTitle }}
          </p>
          <p
            v-else-if="preview.nodeContext?.subtitle"
            class="mt-0.5 truncate text-caption-sm text-fg-tertiary"
          >
            {{ preview.nodeContext.subtitle }}
          </p>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-1.5">
        <UiBadge v-if="contentMatch" size="sm">
          {{ mediaRangeLabel ?? knowledgeLocationLabel(contentMatch.locator) }}
        </UiBadge>
        <UiBadge v-else-if="structureMatch" size="sm">
          {{
            structureMatch.nodeKind === "section"
              ? t("spaces.canvas.kinds.section")
              : t("spaces.canvas.kinds.group")
          }}
        </UiBadge>
        <UiBadge v-if="contentMatch?.matchOrigin === 'semantic'" size="sm" variant="accent">
          {{ t("spaces.search.preview.semanticMatch") }}
        </UiBadge>
        <UiBadge v-if="preview.nodeContext?.objectTypeLabel" size="sm" variant="neutral">
          {{ preview.nodeContext.objectTypeLabel }}
        </UiBadge>
        <span
          v-if="preview.nodeContext && preview.nodeContext.relationCount > 0"
          class="inline-flex items-center gap-1 text-caption-sm text-fg-tertiary tabular-nums"
        >
          <Link2 class="size-3" />
          {{ t("spaces.search.preview.relationsCount", { count: preview.nodeContext.relationCount }) }}
        </span>
      </div>

      <div
        v-if="contentMatch && totalHits > 1"
        data-testid="search-preview-hit-stepper"
        class="flex items-center justify-between rounded-md bg-surface-muted px-2 py-1"
      >
        <span class="text-caption-sm text-fg-secondary tabular-nums">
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
            @click="emit('stepHit', -1)"
          >
            <ChevronLeft class="size-3.5" />
          </UiIconButton>
          <UiIconButton
            size="sm"
            variant="ghost"
            :label="t('spaces.search.preview.nextHit')"
            data-testid="search-preview-next-hit"
            @click="emit('stepHit', 1)"
          >
            <ChevronRight class="size-3.5" />
          </UiIconButton>
        </div>
      </div>

      <div
        v-if="contentMatch && mediaRangeLabel"
        class="flex items-center gap-2 rounded-md bg-surface-muted/80 px-2.5 py-2"
      >
        <AudioLines class="size-3.5 shrink-0 text-fg-accent" />
        <span class="text-caption-sm font-medium text-fg-secondary tabular-nums">
          {{ mediaRangeLabel }}
        </span>
      </div>

      <div v-if="contentMatch" class="rounded-md bg-surface-muted/70 p-2.5">
        <p class="max-h-44 overflow-y-auto text-caption leading-relaxed whitespace-pre-wrap text-fg-primary">
          <template v-for="(part, index) in highlightedSnippet(contentMatch.snippet)" :key="index">
            <mark v-if="part.match" class="rounded-sm bg-surface-selected px-0.5 text-fg-primary">{{
              part.text
            }}</mark>
            <template v-else>{{ part.text }}</template>
          </template>
        </p>
        <p
          v-if="previewText.length > contentMatch.snippet.length + 24"
          class="mt-2 line-clamp-4 border-t border-stroke-divider pt-2 text-caption-sm leading-relaxed text-fg-tertiary"
        >
          {{ previewText }}
        </p>
      </div>

      <div
        v-else-if="structureMatch && preview.spatialContext"
        class="space-y-2 rounded-md bg-surface-muted/70 p-2.5"
      >
        <p class="text-caption-sm font-medium text-fg-secondary tabular-nums">
          {{
            t("spaces.search.preview.memberCount", {
              count: preview.spatialContext.memberCount,
            })
          }}
        </p>
        <ul v-if="preview.spatialContext.sampleTitles.length" class="space-y-1">
          <li
            v-for="title in preview.spatialContext.sampleTitles"
            :key="title"
            class="truncate text-caption text-fg-secondary"
          >
            {{ title }}
          </li>
        </ul>
      </div>
    </div>

    <div v-else class="grid flex-1 place-items-center text-center">
      <p class="text-caption text-fg-tertiary">{{ t("spaces.search.preview.empty") }}</p>
    </div>

    <div v-if="preview" class="mt-3 border-t border-stroke-divider pt-2.5">
      <UiButton
        size="sm"
        variant="primary"
        class="w-full justify-center gap-1.5"
        data-testid="search-preview-open"
        @click="emit('open', preview.match)"
      >
        <span>{{ t("spaces.search.preview.openMatch") }}</span>
        <CornerDownLeft class="size-3.5" />
      </UiButton>
    </div>
  </aside>
</template>
