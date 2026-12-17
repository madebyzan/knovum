<script setup lang="ts">
import { useI18n } from "vue-i18n";

import UiShimmerText from "../../../../shared/ui/UiShimmerText.vue";
import { searchMatchKey, type ContentSearchMatch } from "../search-match";
import SpaceSearchKnowledgeMatch from "./SpaceSearchKnowledgeMatch.vue";
import SpaceSearchSemanticSkeleton from "./SpaceSearchSemanticSkeleton.vue";

defineProps<{
  matches: readonly ContentSearchMatch[];
  pending: boolean;
  hasDirectMatches: boolean;
  showSpaceTitle: boolean;
  highlightedKey: string | null;
  resolveThumbnail: (spaceId: string | undefined, nodeId: string) => string | undefined;
}>();

const emit = defineEmits<{ select: [match: ContentSearchMatch] }>();
const { t } = useI18n();
</script>

<template>
  <div
    class="flex items-center justify-between gap-2 px-2.5 pt-3 pb-1"
    :class="hasDirectMatches ? 'mt-1.5 border-t border-stroke-divider' : ''"
  >
    <UiShimmerText v-if="pending" indicator="spark" class="text-caption-sm font-medium">
      {{ t("spaces.search.semantic.relatedHeading") }}
    </UiShimmerText>
    <span v-else class="text-caption-sm font-medium tracking-label-uppercase text-fg-tertiary uppercase">
      {{ t("spaces.search.semantic.relatedHeading") }}
    </span>
    <span v-if="matches.length > 0" class="text-caption-sm text-fg-tertiary tabular-nums">
      {{ matches.length }}
    </span>
  </div>
  <SpaceSearchKnowledgeMatch
    v-for="match in matches"
    :key="searchMatchKey(match)"
    :match="match"
    :thumbnail-src="resolveThumbnail(match.spaceId, match.nodeId)"
    :show-space-title="showSpaceTitle"
    :active="highlightedKey === searchMatchKey(match)"
    @select="emit('select', $event)"
  />
  <SpaceSearchSemanticSkeleton
    v-if="pending && matches.length === 0"
    :count="2"
    data-testid="search-semantic-loading-tail"
  />
</template>
