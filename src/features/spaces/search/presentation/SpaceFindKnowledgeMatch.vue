<script setup lang="ts">
import { ListboxItem } from "reka-ui";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { formatDurationMs } from "../../../../foundation/media/format-duration";
import UiBadge from "../../../../shared/ui/UiBadge.vue";
import { nodeIcon } from "../../canvas/workbench/presentation/node-icon";
import { knowledgeLocationLabel } from "../../model/knowledge/location-label";
import { matchLocatorFor, type SpaceMatchLocator } from "../../model/knowledge/match-locator";
import type { KnowledgeSearchMatch } from "../../model/knowledge/schema/search-match";
import { highlightedSnippet } from "../highlighted-snippet";

const props = defineProps<{
  match: KnowledgeSearchMatch;
  value?: unknown;
  spaceTitle?: string | undefined;
}>();
const emit = defineEmits<{ select: [] }>();
const { t } = useI18n();
const badgeLabel = computed(() => matchBadgeLabel(props.match));
const itemValue = computed(() => props.value ?? `match:${props.match.chunkId}`);
const textValue = computed(() =>
  props.spaceTitle
    ? `${props.match.nodeTitle} ${props.spaceTitle} ${props.match.text}`
    : `${props.match.nodeTitle} ${props.match.text}`,
);

function matchBadgeLabel(match: KnowledgeSearchMatch): string | null {
  const locator: SpaceMatchLocator = matchLocatorFor(match);
  if (locator.kind === "image-description") return t("spaces.processing.matchBadge.imageDescription");
  if (locator.kind === "video-cover") return t("spaces.processing.matchBadge.videoCover");
  if (locator.kind === "media-time-range")
    return t("spaces.processing.matchBadge.mediaTimeRange", {
      start: formatDurationMs(locator.startMs),
      end: formatDurationMs(locator.endMs),
    });
  return null;
}
</script>

<template>
  <ListboxItem
    :value="itemValue"
    :text-value="textValue"
    class="flex min-h-(--knovum-command-palette-item-height) w-full cursor-default items-start gap-2.5 rounded-md px-2.5 py-2.5 text-left outline-none data-highlighted:bg-(--knovum-sidebar-item-bg-selected)"
    @select="emit('select')"
  >
    <span
      class="mt-0.5 grid size-7 shrink-0 place-items-center rounded-md bg-surface-control text-fg-secondary"
      ><component :is="nodeIcon(match.nodeKind)" class="size-3.5"
    /></span>
    <span class="min-w-0 flex-1">
      <span class="flex min-w-0 items-center gap-2"
        ><strong class="truncate text-label font-medium">{{ match.nodeTitle }}</strong
        ><UiBadge v-if="badgeLabel" size="sm"> {{ badgeLabel }} </UiBadge
        ><span class="shrink-0 text-caption-sm text-fg-tertiary">{{
          knowledgeLocationLabel(match.locator)
        }}</span></span
      >
      <span v-if="spaceTitle" class="mt-0.5 block truncate text-caption-sm text-fg-tertiary">{{
        spaceTitle
      }}</span>
      <span class="mt-0.5 line-clamp-2 block text-caption leading-relaxed text-fg-secondary"
        ><template v-for="(part, index) in highlightedSnippet(match.snippet)" :key="index"
          ><mark v-if="part.match" class="rounded-sm bg-surface-selected px-0.5 text-fg-primary">{{
            part.text
          }}</mark
          ><template v-else>{{ part.text }}</template></template
        ></span
      >
    </span>
  </ListboxItem>
</template>
