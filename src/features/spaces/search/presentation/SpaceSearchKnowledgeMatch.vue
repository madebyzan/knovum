<script setup lang="ts">
import { CornerDownLeft } from "@lucide/vue";
import { ListboxItem } from "reka-ui";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { highlightedSnippet } from "../highlighted-snippet";
import { searchMatchKey, type ContentSearchMatch } from "../search-match";
import { localizeSearchLocationLabel } from "../search-preview-context";
import SpaceSearchNodeThumbnail from "./SpaceSearchNodeThumbnail.vue";
import SpaceSearchSnippet from "./SpaceSearchSnippet.vue";

const props = defineProps<{
  match: ContentSearchMatch;
  thumbnailSrc?: string | undefined;
  showSpaceTitle?: boolean | undefined;
  active?: boolean | undefined;
}>();

const emit = defineEmits<{ select: [match: ContentSearchMatch] }>();

const { t } = useI18n();
const itemKey = computed(() => searchMatchKey(props.match));
const locationCaption = computed(() => localizeSearchLocationLabel(props.match, t));
const segments = computed(() => highlightedSnippet(props.match.snippet));
const textValue = computed(() =>
  props.showSpaceTitle && props.match.spaceTitle
    ? `${props.match.nodeTitle} ${props.match.spaceTitle} ${locationCaption.value}`
    : `${props.match.nodeTitle} ${locationCaption.value}`,
);
</script>

<template>
  <ListboxItem
    :value="itemKey"
    :text-value="textValue"
    :data-active="active || undefined"
    data-testid="search-knowledge-match"
    class="group flex min-h-(--knovum-command-palette-item-height) w-full min-w-0 cursor-default items-start gap-3 rounded-lg px-2.5 py-2 text-left transition-colors duration-100 ease-standard outline-none data-[active=true]:bg-(--knovum-sidebar-item-bg-selected)"
    @select="emit('select', match)"
  >
    <SpaceSearchNodeThumbnail class="mt-0.5" :node-kind="match.nodeKind" :src="thumbnailSrc" />

    <span class="min-w-0 flex-1">
      <span class="flex min-w-0 items-baseline justify-between gap-2">
        <strong class="min-w-0 flex-1 truncate text-label font-medium text-fg-primary">
          {{ match.nodeTitle }}
        </strong>
        <span class="shrink-0 text-caption-sm text-fg-tertiary">{{ locationCaption }}</span>
      </span>

      <span
        v-if="showSpaceTitle && match.spaceTitle"
        class="mt-0.5 block truncate text-caption-sm text-fg-tertiary"
      >
        {{ match.spaceTitle }}
      </span>

      <span
        v-if="segments.length > 0"
        class="mt-1 line-clamp-2 min-w-0 text-caption leading-snug [overflow-wrap:anywhere] break-words text-fg-secondary"
      >
        <SpaceSearchSnippet :segments="segments" />
      </span>
    </span>

    <CornerDownLeft
      class="mt-1 size-3.5 shrink-0 text-fg-tertiary opacity-0 transition-opacity duration-100 ease-standard group-data-[active=true]:opacity-75"
    />
  </ListboxItem>
</template>
