<script setup lang="ts">
import { ChevronRight, Link2 } from "@lucide/vue";
import { computed, nextTick, shallowRef, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";

import type { WikiLinkBacklink } from "../../../../shared/contracts/generated/spaces/WikiLinkBacklink";
import { nodeIcon } from "../../canvas/host/presentation/node-icon";
import type { SpaceNodeKind } from "../../model/nodes/node-payload";
import { openSpaceNode } from "../../session/canvas/selection-actions";
import { buildSourceReaderLocator, defaultSourceLocation } from "../../session/source-reader-target";
import { useSpaceStore } from "../../session/space-store";

const props = defineProps<{
  backlinks: readonly WikiLinkBacklink[];
  unresolvedBacklinks: readonly WikiLinkBacklink[];
}>();

const store = useSpaceStore();
const { t } = useI18n();
const rootRef = useTemplateRef<HTMLElement>("rootRef");
const expanded = shallowRef(false);

const totalCount = computed(() => props.backlinks.length + props.unresolvedBacklinks.length);

function liveSourceNode(sourceNodeId: string) {
  return store.nodeById.get(sourceNodeId);
}

function sourceTitle(item: WikiLinkBacklink) {
  return liveSourceNode(item.sourceNodeId)?.data.title.trim() || item.sourceTitle;
}

function sourceKind(item: WikiLinkBacklink): SpaceNodeKind {
  return liveSourceNode(item.sourceNodeId)?.data.kind ?? (item.sourceKind as SpaceNodeKind);
}

async function openBacklink(item: WikiLinkBacklink) {
  const sourceNode = liveSourceNode(item.sourceNodeId);
  if (!sourceNode) return;
  if (sourceNode.data.kind === "markdown" || sourceNode.data.kind === "note") {
    const locator = buildSourceReaderLocator(
      sourceNode.data,
      defaultSourceLocation(sourceNode.data),
      item.contextSnippet || undefined,
    );
    await store.openEditorAtSource({
      nodeId: sourceNode.id,
      nodeTitle: sourceNode.data.title,
      locator,
    });
    return;
  }
  await openSpaceNode(sourceNode);
}

async function expandAndScroll() {
  expanded.value = true;
  await nextTick();
  rootRef.value?.scrollIntoView({ behavior: "smooth", block: "start" });
}

defineExpose({ expandAndScroll });
</script>

<template>
  <section
    v-if="totalCount > 0"
    ref="rootRef"
    data-testid="document-backlinks"
    class="mt-14 border-t border-stroke-divider pt-5 select-none"
  >
    <button
      type="button"
      data-testid="document-backlinks-toggle"
      :aria-expanded="expanded"
      class="group flex w-full items-center gap-2 rounded-md py-1 text-left transition-colors duration-100 ease-standard outline-none hover:text-fg-primary focus-visible:ring-2 focus-visible:ring-stroke-focus"
      @click="expanded = !expanded"
    >
      <ChevronRight
        class="size-3.5 text-fg-tertiary transition-transform duration-150 ease-standard"
        :class="expanded && 'rotate-90'"
        :stroke-width="1.75"
      />
      <Link2 class="size-3.5 text-fg-tertiary" :stroke-width="1.6" />
      <span class="text-caption font-medium text-fg-secondary group-hover:text-fg-primary">
        {{ t("spaces.richtext.wikilink.backlinks.title") }}
      </span>
      <span
        class="rounded-sm bg-surface-control px-1.5 py-px text-caption-sm font-medium text-fg-secondary tabular-nums"
      >
        {{ totalCount }}
      </span>
    </button>

    <div v-if="expanded" class="mt-3 space-y-4 pl-1">
      <div v-if="backlinks.length" class="space-y-1.5">
        <button
          v-for="(item, index) in backlinks"
          :key="`resolved:${item.sourceNodeId}:${index}`"
          type="button"
          data-testid="document-backlink-item"
          class="block w-full rounded-lg border border-stroke-divider bg-surface-panel/70 px-3 py-2.5 text-left transition-colors duration-100 ease-standard hover:border-stroke-default hover:bg-surface-control/60 focus-visible:outline-2 focus-visible:outline-stroke-focus"
          @click="openBacklink(item)"
        >
          <div class="flex min-w-0 items-center gap-2">
            <component
              :is="nodeIcon(sourceKind(item))"
              class="size-3.5 shrink-0 text-fg-tertiary"
              :stroke-width="1.6"
            />
            <span class="min-w-0 flex-1 truncate text-caption font-medium text-fg-primary">
              {{ sourceTitle(item) }}
            </span>
            <span
              v-if="item.alias"
              class="shrink-0 truncate rounded-sm bg-surface-accent-subtle px-1.5 py-px text-caption-sm text-fg-accent"
            >
              {{ item.alias }}
            </span>
          </div>
          <p
            v-if="item.contextSnippet"
            class="mt-1 line-clamp-2 text-caption leading-relaxed text-fg-secondary select-text"
          >
            {{ item.contextSnippet }}
          </p>
        </button>
      </div>

      <div v-if="unresolvedBacklinks.length" class="space-y-1.5">
        <h4 class="text-caption-sm font-medium text-fg-tertiary">
          {{
            t(
              "spaces.richtext.wikilink.backlinks.unresolved",
              { count: unresolvedBacklinks.length },
              unresolvedBacklinks.length,
            )
          }}
        </h4>
        <button
          v-for="(item, index) in unresolvedBacklinks"
          :key="`unresolved:${item.sourceNodeId}:${index}`"
          type="button"
          data-testid="document-unresolved-backlink-item"
          class="block w-full rounded-lg border border-dashed border-stroke-default bg-surface-panel/45 px-3 py-2.5 text-left transition-colors duration-100 ease-standard hover:bg-surface-control/60 focus-visible:outline-2 focus-visible:outline-stroke-focus"
          @click="openBacklink(item)"
        >
          <div class="flex min-w-0 items-center gap-2">
            <component
              :is="nodeIcon(sourceKind(item))"
              class="size-3.5 shrink-0 text-fg-tertiary"
              :stroke-width="1.6"
            />
            <span class="min-w-0 flex-1 truncate text-caption font-medium text-fg-primary">
              {{ sourceTitle(item) }}
            </span>
          </div>
          <p
            v-if="item.contextSnippet"
            class="mt-1 line-clamp-2 text-caption leading-relaxed text-fg-secondary select-text"
          >
            {{ item.contextSnippet }}
          </p>
        </button>
      </div>
    </div>
  </section>
</template>
