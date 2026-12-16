<script setup lang="ts">
import { FolderSearch, Globe2, Search, Sparkles, X } from "@lucide/vue";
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
import { computed, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import { POPUP_ANIMATE_CLASSES } from "../../../../shared/ui/ui-classes";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiSegmentedControl from "../../../../shared/ui/UiSegmentedControl.vue";
import UiShimmerText from "../../../../shared/ui/UiShimmerText.vue";
import UiSpinner from "../../../../shared/ui/UiSpinner.vue";
import { SEARCH_CATEGORY_ORDER, type SearchCategory } from "../search-category";
import { searchMatchKey, type SearchScope } from "../search-match";
import { useUnifiedSearch } from "../use-unified-search";
import SpaceSearchCategoryFilter from "./SpaceSearchCategoryFilter.vue";
import SpaceSearchDefaultNodes from "./SpaceSearchDefaultNodes.vue";
import SpaceSearchEmptyState from "./SpaceSearchEmptyState.vue";
import SpaceSearchKnowledgeMatch from "./SpaceSearchKnowledgeMatch.vue";
import SpaceSearchPreview from "./SpaceSearchPreview.vue";
import SpaceSearchSemanticSkeleton from "./SpaceSearchSemanticSkeleton.vue";
import SpaceSearchStatus from "./SpaceSearchStatus.vue";
import SpaceSearchStructureMatch from "./SpaceSearchStructureMatch.vue";

const props = defineProps<{ initialScope: SearchScope }>();
const open = defineModel<boolean>("open", { required: true });
const { t } = useI18n();
const filterInput = useTemplateRef<{ $el?: HTMLInputElement }>("filterInput");
const search = useUnifiedSearch(open, props.initialScope);

const scopeOptions = computed(() => [
  { value: "space" as const, label: t("spaces.search.scope.currentSpace"), icon: FolderSearch },
  { value: "global" as const, label: t("spaces.search.scope.allSpaces"), icon: Globe2 },
]);

const visibleCategories = computed<readonly SearchCategory[]>(() => {
  if (!search.trimmed.value) return [];
  const counts = search.categoryCounts.value;
  const nonEmptyKinds = SEARCH_CATEGORY_ORDER.filter((kind) => kind !== "all" && counts[kind] > 0);
  if (nonEmptyKinds.length < 2 && search.category.value === "all") return [];
  return ["all", ...nonEmptyKinds];
});

const hasAnyMatches = computed(
  () => search.directMatches.value.length > 0 || search.semanticMatches.value.length > 0,
);
const hasPreviewableTarget = computed(() =>
  Boolean(search.highlightedPreview.value || search.highlightedDefaultNode.value),
);
const canEnableSemantic = computed(
  () =>
    search.semanticSearch.status.value === "unavailable" || search.semanticSearch.status.value === "disabled",
);

function focusQueryInput() {
  filterInput.value?.$el?.focus();
}

function clearQuery() {
  search.query.value = "";
  focusQueryInput();
}

function handleScopeChange(next: SearchScope) {
  search.setScope(next);
  focusQueryInput();
}

function handleHighlight(payload: { value: unknown } | undefined) {
  if (!payload || typeof payload.value !== "string") return;
  search.highlightMatchByKey(payload.value);
}

function handleFilterKeydown(event: KeyboardEvent) {
  if (event.key === "Tab" && search.canToggleScope.value) {
    event.preventDefault();
    search.toggleScope();
    return;
  }
  if (event.altKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
    event.preventDefault();
    search.stepPreviewHit(event.key === "ArrowRight" ? 1 : -1);
  }
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay
        class="fixed inset-0 z-40 bg-surface-scrim duration-150 ease-standard data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0"
      />
      <DialogContent
        data-app-command-scope=""
        :aria-describedby="undefined"
        :class="[
          POPUP_ANIMATE_CLASSES,
          'fixed top-[9%] left-1/2 z-50 w-[calc(100vw-2rem)] max-w-[820px] -translate-x-1/2 overflow-hidden rounded-xl border border-stroke-default material-overlay shadow-dialog duration-150 ease-standard outline-none',
        ]"
      >
        <DialogTitle class="sr-only">
          {{
            search.scope.value === "space"
              ? t("spaces.search.find.title")
              : t("spaces.search.allSpaces.title")
          }}
        </DialogTitle>
        <ListboxRoot @highlight="handleHighlight">
          <div class="flex h-13 items-center gap-3 border-b border-stroke-divider px-4">
            <span class="grid size-4 shrink-0 place-items-center text-fg-tertiary">
              <UiSpinner v-if="search.lexicalPending.value" size="sm" />
              <Search v-else class="size-4" />
            </span>
            <ListboxFilter
              ref="filterInput"
              v-model="search.query.value"
              autofocus
              maxlength="512"
              data-testid="search-query-input"
              :placeholder="
                search.scope.value === 'space'
                  ? t('spaces.search.find.placeholder')
                  : t('spaces.search.allSpaces.placeholder')
              "
              class="h-full min-w-0 flex-1 border-0 bg-transparent text-body-lg text-fg-primary outline-none placeholder:text-fg-tertiary"
              @keydown="handleFilterKeydown"
            />
            <UiIconButton
              v-if="search.query.value.length > 0"
              size="sm"
              variant="ghost"
              :label="t('common.clearSearch')"
              data-testid="search-clear-query"
              @mousedown.prevent
              @click="clearQuery"
            >
              <X class="size-3.5" />
            </UiIconButton>
            <UiSegmentedControl
              v-if="search.canToggleScope.value"
              data-testid="search-scope-control"
              :model-value="search.scope.value"
              :options="scopeOptions"
              :aria-label="t('spaces.search.scope.label')"
              @update:model-value="handleScopeChange"
            />
          </div>

          <SpaceSearchCategoryFilter
            v-model="search.category.value"
            :categories="visibleCategories"
            :counts="search.categoryCounts.value"
          />

          <div
            class="grid h-[min(480px,calc(100vh-14rem))] min-h-64 grid-cols-1"
            :class="
              hasPreviewableTarget
                ? 'divide-stroke-divider md:grid-cols-[minmax(0,1fr)_348px] md:divide-x'
                : ''
            "
          >
            <ListboxContent class="min-h-0 space-y-0.5 overflow-x-hidden overflow-y-auto p-2">
              <template v-if="!search.query.value.trim()">
                <SpaceSearchDefaultNodes
                  v-if="search.scope.value === 'space' && search.defaultNodes.value.length > 0"
                  :nodes="search.defaultNodes.value"
                  :resolve-thumbnail="search.resolveThumbnail"
                  :highlighted-key="search.highlightedKey.value"
                  @select="search.selectDefaultNode"
                  @highlight="search.highlightMatchByKey"
                />
                <SpaceSearchEmptyState v-else variant="idle" :scope="search.scope.value" />
              </template>

              <template v-else>
                <template v-for="match in search.directMatches.value" :key="searchMatchKey(match)">
                  <SpaceSearchStructureMatch
                    v-if="match.kind === 'structure'"
                    :match="match"
                    :active="search.highlightedKey.value === searchMatchKey(match)"
                    @select="search.selectMatch"
                    @highlight="search.highlightMatchByKey"
                  />
                  <SpaceSearchKnowledgeMatch
                    v-else
                    :match="match"
                    :thumbnail-src="search.resolveThumbnail(match.spaceId, match.nodeId)"
                    :show-space-title="search.scope.value === 'global'"
                    :active="search.highlightedKey.value === searchMatchKey(match)"
                    @select="search.selectMatch"
                    @highlight="search.highlightMatchByKey"
                  />
                </template>

                <SpaceSearchSemanticSkeleton
                  v-if="search.holdingEmptyForSemantic.value"
                  :count="3"
                  :label="t('spaces.search.semantic.searching')"
                  test-id="search-semantic-loading-empty"
                />

                <template
                  v-else-if="
                    search.semanticMatches.value.length > 0 || (search.semanticPending.value && hasAnyMatches)
                  "
                >
                  <div
                    class="flex items-center justify-between gap-2 px-2.5 pt-3 pb-1"
                    :class="
                      search.directMatches.value.length > 0 ? 'mt-1.5 border-t border-stroke-divider' : ''
                    "
                  >
                    <UiShimmerText
                      v-if="search.semanticPending.value"
                      indicator="spark"
                      class="text-caption-sm font-medium"
                    >
                      {{ t("spaces.search.semantic.relatedHeading") }}
                    </UiShimmerText>
                    <span
                      v-else
                      class="inline-flex items-center gap-1.5 text-caption-sm font-medium tracking-label-uppercase text-fg-tertiary uppercase"
                    >
                      <Sparkles class="size-3 text-fg-accent" />
                      {{ t("spaces.search.semantic.relatedHeading") }}
                    </span>
                    <span
                      v-if="search.semanticMatches.value.length > 0"
                      class="text-caption-sm text-fg-tertiary tabular-nums"
                    >
                      {{ search.semanticMatches.value.length }}
                    </span>
                  </div>
                  <SpaceSearchKnowledgeMatch
                    v-for="match in search.semanticMatches.value"
                    :key="searchMatchKey(match)"
                    :match="match"
                    :thumbnail-src="search.resolveThumbnail(match.spaceId, match.nodeId)"
                    :show-space-title="search.scope.value === 'global'"
                    :active="search.highlightedKey.value === searchMatchKey(match)"
                    @select="search.selectMatch"
                    @highlight="search.highlightMatchByKey"
                  />
                  <SpaceSearchSemanticSkeleton
                    v-if="search.semanticPending.value && search.semanticMatches.value.length === 0"
                    :count="2"
                    test-id="search-semantic-loading-tail"
                  />
                </template>

                <SpaceSearchEmptyState
                  v-if="search.lexicalFailed.value"
                  variant="error"
                  :scope="search.scope.value"
                  @retry="search.retry"
                />
                <SpaceSearchEmptyState
                  v-else-if="search.showEmptyState.value"
                  variant="empty"
                  :scope="search.scope.value"
                  :can-enable-semantic="canEnableSemantic"
                  @enable-semantic="search.semanticSearch.enable()"
                />
              </template>
            </ListboxContent>

            <SpaceSearchPreview
              v-if="hasPreviewableTarget"
              :preview="search.highlightedPreview.value"
              :default-node="search.highlightedDefaultNode.value"
              :active-hit-index="search.activePreviewHitIndex.value"
              :show-space-title="search.scope.value === 'global'"
              @open="search.selectMatch"
              @open-default-node="search.selectDefaultNode"
              @step-hit="search.stepPreviewHit"
            />
          </div>

          <SpaceSearchStatus
            :semantic-status="search.semanticSearch.status.value"
            :semantic-pending="search.semanticPending.value"
            :semantic-failed="search.semanticFailed.value"
            :can-toggle-scope="search.canToggleScope.value"
            @enable-semantic="search.semanticSearch.enable()"
          />
        </ListboxRoot>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
