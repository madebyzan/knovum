<script setup lang="ts">
import { AudioLines, CornerDownLeft } from "@lucide/vue";
import { ListboxItem } from "reka-ui";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { formatDurationMs } from "../../../../foundation/media/format-duration";
import UiBadge from "../../../../shared/ui/UiBadge.vue";
import { nodeIcon } from "../../canvas/host/presentation/node-icon";
import { knowledgeLocationLabel } from "../../model/knowledge/location-label";
import { matchLocatorFor, type SpaceMatchLocator } from "../../model/knowledge/match-locator";
import { highlightedSnippet } from "../highlighted-snippet";
import { searchMatchKey, type KnowledgeSearchItem } from "../search-match";

const props = defineProps<{
  match: KnowledgeSearchItem;
  thumbnailSrc?: string | undefined;
  showSpaceTitle?: boolean | undefined;
  active?: boolean | undefined;
}>();

const emit = defineEmits<{
  select: [match: KnowledgeSearchItem];
  highlight: [key: string];
}>();

const { t } = useI18n();
const itemKey = computed(() => searchMatchKey(props.match));
const locator = computed<SpaceMatchLocator>(() => matchLocatorFor(props.match));
const isMediaTranscript = computed(() => locator.value.kind === "media-time-range");
const locationText = computed(() => knowledgeLocationLabel(props.match.locator));
const mediaBadgeLabel = computed(() => {
  const loc = locator.value;
  if (loc.kind === "image-description") return t("spaces.processing.matchBadge.imageDescription");
  if (loc.kind === "video-cover") return t("spaces.processing.matchBadge.videoCover");
  if (loc.kind === "media-time-range") {
    return t("spaces.processing.matchBadge.mediaTimeRange", {
      start: formatDurationMs(loc.startMs),
      end: formatDurationMs(loc.endMs),
    });
  }
  return null;
});
const textValue = computed(() =>
  props.showSpaceTitle && props.match.spaceTitle
    ? `${props.match.nodeTitle} ${props.match.spaceTitle} ${props.match.text}`
    : `${props.match.nodeTitle} ${props.match.text}`,
);
</script>

<template>
  <ListboxItem
    :value="itemKey"
    :text-value="textValue"
    :data-active="active || undefined"
    :data-testid="match.matchOrigin === 'semantic' ? 'search-semantic-match' : 'search-direct-match'"
    class="group flex min-h-(--knovum-command-palette-item-height) w-full cursor-default items-start gap-3 rounded-lg px-2.5 py-2 text-left transition-colors duration-100 ease-standard outline-none data-highlighted:bg-(--knovum-sidebar-item-bg-selected) data-[active=true]:bg-(--knovum-sidebar-item-bg-selected)"
    @select="emit('select', match)"
    @pointermove="emit('highlight', itemKey)"
  >
    <span
      class="relative mt-0.5 grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg text-fg-secondary"
      :class="
        thumbnailSrc
          ? 'bg-surface-muted ring-1 ring-stroke-default ring-inset'
          : 'bg-surface-control/80 ring-1 ring-stroke-divider ring-inset'
      "
    >
      <img v-if="thumbnailSrc" :src="thumbnailSrc" alt="" loading="lazy" class="size-full object-cover" />
      <AudioLines v-else-if="isMediaTranscript" class="size-4 text-fg-accent" />
      <component :is="nodeIcon(match.nodeKind)" v-else class="size-4" />
    </span>
    <span class="min-w-0 flex-1">
      <span class="flex min-w-0 items-center gap-2">
        <strong class="min-w-0 flex-1 truncate text-label font-medium text-fg-primary">
          {{ match.nodeTitle }}
        </strong>
        <UiBadge
          v-if="mediaBadgeLabel"
          size="sm"
          :variant="isMediaTranscript ? 'accent' : 'neutral'"
          class="shrink-0"
        >
          {{ mediaBadgeLabel }}
        </UiBadge>
        <span v-else-if="locationText" class="shrink-0 text-caption-sm text-fg-tertiary tabular-nums">
          {{ locationText }}
        </span>
      </span>
      <span
        v-if="showSpaceTitle && match.spaceTitle"
        class="mt-0.5 block truncate text-caption-sm text-fg-tertiary"
      >
        {{ match.spaceTitle }}
      </span>
      <span class="mt-0.5 line-clamp-2 block text-caption leading-[1.45] text-fg-secondary">
        <template v-for="(part, index) in highlightedSnippet(match.snippet)" :key="index">
          <mark
            v-if="part.match"
            class="rounded-[3px] bg-surface-accent-subtle px-0.5 font-medium text-fg-accent"
            >{{ part.text }}</mark
          >
          <template v-else>{{ part.text }}</template>
        </template>
      </span>
    </span>
    <CornerDownLeft
      class="mt-1 size-3.5 shrink-0 text-fg-tertiary opacity-0 transition-opacity duration-100 ease-standard group-data-highlighted:opacity-75 group-data-[active=true]:opacity-75"
    />
  </ListboxItem>
</template>
