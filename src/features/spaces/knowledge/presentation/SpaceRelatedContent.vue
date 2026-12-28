<script setup lang="ts">
import { LocateFixed, Search, TriangleAlert } from "@lucide/vue";
import { camelCase } from "es-toolkit";
import { storeToRefs } from "pinia";
import { computed, shallowRef, toRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import RelatedNexusIcon from "../../../../shared/ui/icons/RelatedNexusIcon.vue";
import UiShimmerText from "../../../../shared/ui/UiShimmerText.vue";
import { spaceCanvasOverviewSource } from "../../assets/node-preview-source";
import { nodeIcon } from "../../canvas/host/presentation/node-icon";
import { revealSpaceNode } from "../../session/canvas/selection-actions";
import { useRelatedContent } from "../../session/knowledge/queries/use-related-content";
import SpaceInspectorSection from "../../session/presentation/SpaceInspectorSection.vue";
import { useSpaceStore } from "../../session/space-store";

const props = defineProps<{ nodeId: string }>();
const { t } = useI18n();
const store = useSpaceStore();
const { activeSpaceId, nodes } = storeToRefs(store);
const nodeId = toRef(props, "nodeId");
const { query, indexStatus, preparing, prepare } = useRelatedContent(activeSpaceId, nodeId);
const expanded = shallowRef(false);
const currentNodes = computed(() => new Map(nodes.value.map((node) => [node.id, node])));
const items = computed(() =>
  (query.data.value?.matches ?? []).flatMap((item) => {
    const node = currentNodes.value.get(item.nodeId);
    if (!node) return [];
    const data = node.data;
    return [
      {
        nodeId: item.nodeId,
        nodeTitle: data.title,
        nodeKind: data.kind,
        thumbnail: spaceCanvasOverviewSource(data),
      },
    ];
  }),
);
const visibleItems = computed(() => (expanded.value ? items.value : items.value.slice(0, 3)));
const pending = computed(
  () =>
    preparing.value ||
    query.isPending.value ||
    (query.data.value?.state === "unindexed" &&
      (indexStatus.value === "scheduled" || indexStatus.value === "indexing")),
);
watch(nodeId, () => (expanded.value = false));

function reveal(relatedNodeId: string) {
  revealSpaceNode(relatedNodeId);
}

function retry() {
  if (indexStatus.value === "unavailable" && query.data.value?.state === "unindexed") {
    void prepare();
  } else {
    void query.refetch();
  }
}
</script>

<template>
  <SpaceInspectorSection
    :title="t('spaces.knowledge.related.title')"
    :icon="RelatedNexusIcon"
    :count="items.length"
  >
    <div
      v-if="
        !preparing &&
        (query.isError.value || (indexStatus === 'unavailable' && query.data.value?.state === 'unindexed'))
      "
      class="flex items-start gap-2 rounded-lg border border-stroke-danger/30 bg-surface-danger-subtle px-2.5 py-2 text-caption text-fg-danger"
    >
      <TriangleAlert class="mt-0.5 size-3.5 shrink-0" />
      <div>
        <p>{{ t("spaces.knowledge.related.unavailable") }}</p>
        <button type="button" class="mt-1 underline" @click="retry">{{ t("common.retry") }}</button>
      </div>
    </div>
    <div v-else-if="pending" class="py-1 text-caption" role="status">
      <UiShimmerText indicator>{{ t("spaces.knowledge.related.indexing") }}</UiShimmerText>
    </div>
    <div
      v-else-if="query.data.value?.state === 'unindexed'"
      class="py-1 text-caption leading-relaxed text-fg-tertiary"
    >
      <p>{{ t("spaces.knowledge.related.notIndexed") }}</p>
      <button type="button" class="mt-1 text-fg-secondary underline hover:text-fg-primary" @click="prepare">
        {{ t("spaces.knowledge.related.prepare") }}
      </button>
    </div>
    <p
      v-else-if="query.data.value?.state === 'no_content'"
      class="py-1 text-caption leading-relaxed text-fg-tertiary"
    >
      {{ t("spaces.knowledge.related.noContent") }}
    </p>
    <div v-else-if="!items.length" class="flex items-center gap-2 py-1 text-caption text-fg-tertiary">
      <Search class="size-3.5 shrink-0" :stroke-width="1.5" />{{ t("spaces.knowledge.related.empty") }}
    </div>
    <div v-else class="space-y-0.5">
      <p v-if="expanded" class="pb-1 text-caption leading-relaxed text-fg-tertiary">
        {{ t("spaces.knowledge.related.explanation") }}
      </p>
      <button
        v-for="item in visibleItems"
        :key="item.nodeId"
        type="button"
        class="group -mx-1.5 flex w-[calc(100%+0.75rem)] items-center gap-2.5 rounded-md px-1.5 py-1.5 text-left transition-colors duration-100 hover:bg-surface-control-hover focus-visible:outline-2 focus-visible:outline-stroke-focus"
        :aria-label="`${t('spaces.canvas.revealInCanvas')}: ${item.nodeTitle}`"
        @click="reveal(item.nodeId)"
      >
        <span
          class="grid size-7 shrink-0 place-items-center overflow-hidden rounded-[5px] bg-surface-control text-fg-tertiary ring-1 ring-stroke-divider/60 ring-inset"
        >
          <img
            v-if="item.thumbnail"
            :src="item.thumbnail"
            alt=""
            class="size-full object-cover"
            loading="lazy"
            decoding="async"
          />
          <component :is="nodeIcon(item.nodeKind)" v-else class="size-3.5" :stroke-width="1.5" />
        </span>
        <span class="min-w-0 flex-1">
          <span class="block truncate text-caption font-medium text-fg-primary">{{ item.nodeTitle }}</span>
          <span class="block truncate text-caption-sm text-fg-tertiary">{{
            t(`spaces.nodeTypes.${camelCase(item.nodeKind)}`)
          }}</span>
        </span>
        <LocateFixed
          class="size-3.5 shrink-0 text-fg-tertiary opacity-0 transition-opacity duration-100 group-hover:opacity-100 group-focus-visible:opacity-100"
          :stroke-width="1.6"
        />
      </button>
      <button
        v-if="items.length > 3"
        type="button"
        class="-mx-1.5 mt-0.5 inline-flex items-center rounded-md px-1.5 py-1 text-caption-sm font-medium text-fg-tertiary transition-colors duration-100 hover:bg-surface-control-hover hover:text-fg-primary focus-visible:outline-2 focus-visible:outline-stroke-focus"
        :aria-expanded="expanded"
        @click="expanded = !expanded"
      >
        {{ t(expanded ? "spaces.knowledge.related.showLess" : "spaces.knowledge.related.show") }}
      </button>
    </div>
  </SpaceInspectorSection>
</template>
