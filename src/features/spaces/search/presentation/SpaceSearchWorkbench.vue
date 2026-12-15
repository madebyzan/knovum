<script setup lang="ts">
import { FolderSearch, Globe2, Search } from "@lucide/vue";
import {
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
  ListboxContent,
  ListboxFilter,
  ListboxRoot,
} from "reka-ui";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import UiButton from "../../../../shared/ui/UiButton.vue";
import UiKbd from "../../../../shared/ui/UiKbd.vue";
import UiSegmentedControl from "../../../../shared/ui/UiSegmentedControl.vue";
import UiSpinner from "../../../../shared/ui/UiSpinner.vue";
import { SEARCH_CATEGORY_LABEL_KEY, SEARCH_CATEGORY_ORDER, type SearchCategory } from "../search-category";
import { searchMatchKey, type SearchScope } from "../search-match";
import { useUnifiedSearch } from "../use-unified-search";
import SpaceFindKnowledgeMatch from "./SpaceFindKnowledgeMatch.vue";
import SpaceSearchDefaultNodes from "./SpaceSearchDefaultNodes.vue";
import SpaceSearchPreviewPane from "./SpaceSearchPreviewPane.vue";
import SpaceSearchSemanticSkeleton from "./SpaceSearchSemanticSkeleton.vue";
import SpaceSearchStatusFooter from "./SpaceSearchStatusFooter.vue";
import SpaceSearchStructureMatch from "./SpaceSearchStructureMatch.vue";

const props = defineProps<{ initialScope: SearchScope }>();
const open = defineModel<boolean>("open", { required: true });
const { t } = useI18n();

const {
  scope,
  canToggleScope,
  setScope,
  toggleScope,
  query,
  trimmed,
  category,
  categoryCounts,
  semanticSearch,
  directMatches,
  semanticMatches,
  defaultNodes,
  thumbnailByNodeId,
  lexicalPending,
  semanticPending,
  lexicalFailed,
  semanticFailed,
  holdingEmptyForSemantic,
  showEmptyState,
  highlightedPreview,
  activePreviewHitIndex,
  highlightMatchByKey,
  stepPreviewHit,
  selectMatch,
  selectDefaultNode,
  retry,
} = useUnifiedSearch(open, props.initialScope);

const scopeOptions = computed(() => [
  { value: "space" as const, label: t("spaces.search.scope.currentSpace"), icon: FolderSearch },
  { value: "global" as const, label: t("spaces.search.scope.allSpaces"), icon: Globe2 },
]);

const visibleCategories = computed<readonly SearchCategory[]>(() => {
  if (!trimmed.value) return [];
  const counts = categoryCounts.value;
  const nonEmptyKinds = SEARCH_CATEGORY_ORDER.filter((kind) => kind !== "all" && counts[kind] > 0);
  if (nonEmptyKinds.length < 2 && category.value === "all") return [];
  return ["all", ...nonEmptyKinds];
});

const hasAnyMatches = computed(() => directMatches.value.length > 0 || semanticMatches.value.length > 0);
const canEnableSemantic = computed(
  () => semanticSearch.status.value === "unavailable" || semanticSearch.status.value === "disabled",
);

function handleHighlight(payload: { value: unknown } | undefined) {
  if (!payload || typeof payload.value !== "string" || payload.value.startsWith("node:")) return;
  highlightMatchByKey(payload.value);
}

function handleFilterKeydown(event: KeyboardEvent) {
  if (event.key === "Tab" && canToggleScope.value) {
    event.preventDefault();
    toggleScope();
  }
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-40 bg-surface-scrim/60" />
      <DialogContent
        data-app-command-scope=""
        :aria-describedby="undefined"
        class="fixed top-[10%] left-1/2 z-50 w-[calc(100vw-2rem)] max-w-196 -translate-x-1/2 overflow-hidden rounded-xl border border-stroke-default bg-surface-overlay shadow-dialog outline-none"
      >
        <DialogTitle class="sr-only">
          {{ scope === "space" ? t("spaces.search.find.title") : t("spaces.search.allSpaces.title") }}
        </DialogTitle>
        <ListboxRoot @highlight="handleHighlight">
          <div class="flex h-12 items-center gap-2.5 border-b border-stroke-divider px-3.5">
            <Search class="size-3.5 shrink-0 text-fg-tertiary" />
            <ListboxFilter
              v-model="query"
              autofocus
              maxlength="512"
              data-testid="search-query-input"
              :placeholder="
                scope === 'space'
                  ? t('spaces.search.find.placeholder')
                  : t('spaces.search.allSpaces.placeholder')
              "
              class="h-full min-w-0 flex-1 border-0 bg-transparent text-body-lg outline-none placeholder:text-fg-tertiary"
              @keydown="handleFilterKeydown"
            />
            <UiSpinner v-if="lexicalPending" size="sm" class="shrink-0 text-fg-tertiary" />
            <UiSegmentedControl
              v-if="canToggleScope"
              data-testid="search-scope-control"
              :model-value="scope"
              :options="scopeOptions"
              :aria-label="t('spaces.search.scope.label')"
              @update:model-value="setScope"
            />
            <UiKbd shortcut="esc" />
          </div>

          <div
            v-if="visibleCategories.length > 0"
            data-testid="search-category-filters"
            class="flex items-center gap-1.5 overflow-x-auto border-b border-stroke-divider px-3.5 py-2"
          >
            <button
              v-for="item in visibleCategories"
              :key="item"
              type="button"
              :data-testid="`search-filter-${item}`"
              :aria-pressed="category === item"
              class="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-caption-sm font-medium transition-colors duration-120 ease-standard"
              :class="
                category === item
                  ? 'bg-surface-selected text-fg-accent'
                  : 'bg-surface-control/70 text-fg-secondary hover:bg-surface-control-hover hover:text-fg-primary'
              "
              @click="category = item"
            >
              <span>{{ t(SEARCH_CATEGORY_LABEL_KEY[item]) }}</span>
              <span class="tabular-nums opacity-75">{{ categoryCounts[item] }}</span>
            </button>
          </div>

          <div class="grid grid-cols-1 divide-stroke-divider md:grid-cols-[minmax(0,1fr)_272px] md:divide-x">
            <ListboxContent class="max-h-104 min-h-60 space-y-0.5 overflow-y-auto p-1.5">
              <template v-if="!query.trim()">
                <SpaceSearchDefaultNodes
                  v-if="scope === 'space' && defaultNodes.length > 0"
                  :nodes="defaultNodes"
                  :thumbnail-by-node-id="thumbnailByNodeId"
                  @select="selectDefaultNode"
                />
                <p v-else class="px-3 py-10 text-center text-caption text-fg-tertiary">
                  {{
                    scope === "space" ? t("spaces.search.find.emptyHint") : t("spaces.search.allSpaces.hint")
                  }}
                </p>
              </template>

              <template v-else>
                <template v-for="match in directMatches" :key="searchMatchKey(match)">
                  <SpaceSearchStructureMatch
                    v-if="match.kind === 'structure'"
                    :match="match"
                    @select="selectMatch"
                    @highlight="highlightMatchByKey"
                  />
                  <SpaceFindKnowledgeMatch
                    v-else
                    :match="match"
                    :thumbnail-src="thumbnailByNodeId.get(match.nodeId)"
                    :show-space-title="scope === 'global'"
                    @select="selectMatch"
                    @highlight="highlightMatchByKey"
                  />
                </template>

                <SpaceSearchSemanticSkeleton
                  v-if="holdingEmptyForSemantic"
                  :count="3"
                  :label="t('spaces.search.semantic.searching')"
                  test-id="search-semantic-loading-empty"
                />

                <template v-else-if="semanticMatches.length > 0 || (semanticPending && hasAnyMatches)">
                  <div class="flex items-center gap-2 px-2.5 pt-2.5 pb-1">
                    <span
                      class="text-caption-sm font-medium tracking-label-uppercase text-fg-tertiary uppercase"
                    >
                      {{ t("spaces.search.semantic.relatedHeading") }}
                    </span>
                    <UiSpinner v-if="semanticPending" size="sm" class="text-fg-tertiary" />
                  </div>
                  <SpaceFindKnowledgeMatch
                    v-for="match in semanticMatches"
                    :key="searchMatchKey(match)"
                    :match="match"
                    :thumbnail-src="thumbnailByNodeId.get(match.nodeId)"
                    :show-space-title="scope === 'global'"
                    @select="selectMatch"
                    @highlight="highlightMatchByKey"
                  />
                  <SpaceSearchSemanticSkeleton
                    v-if="semanticPending && semanticMatches.length === 0"
                    :count="2"
                    test-id="search-semantic-loading-tail"
                  />
                </template>

                <div
                  v-if="lexicalFailed"
                  data-testid="search-error-state"
                  class="grid justify-items-center gap-2 px-3 py-8"
                >
                  <p class="text-caption text-fg-danger">{{ t("spaces.search.failed") }}</p>
                  <UiButton size="sm" variant="secondary" @click="retry">{{ t("common.retry") }}</UiButton>
                </div>

                <div
                  v-else-if="showEmptyState"
                  data-testid="search-empty-state"
                  class="grid justify-items-center gap-2.5 px-3 py-10 text-center"
                >
                  <p class="text-caption text-fg-tertiary">
                    {{
                      scope === "space"
                        ? t("spaces.search.find.noResults")
                        : t("spaces.search.allSpaces.noResults")
                    }}
                  </p>
                  <UiButton
                    v-if="canEnableSemantic"
                    size="sm"
                    variant="secondary"
                    data-testid="search-empty-enable-semantic"
                    @click="semanticSearch.enable()"
                  >
                    {{ t("spaces.search.semantic.enablePrompt") }}
                  </UiButton>
                </div>
              </template>
            </ListboxContent>

            <SpaceSearchPreviewPane
              :preview="highlightedPreview"
              :active-hit-index="activePreviewHitIndex"
              :show-space-title="scope === 'global'"
              @open="selectMatch"
              @step-hit="stepPreviewHit"
            />
          </div>

          <SpaceSearchStatusFooter
            :semantic-status="semanticSearch.status.value"
            :semantic-pending="semanticPending"
            :semantic-failed="semanticFailed"
            :can-toggle-scope="canToggleScope"
            @enable-semantic="semanticSearch.enable()"
          />
        </ListboxRoot>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
