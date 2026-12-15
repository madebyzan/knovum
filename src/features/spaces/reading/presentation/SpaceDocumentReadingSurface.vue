<script setup lang="ts">
import { useVirtualizer } from "@tanstack/vue-virtual";
import { uniqBy } from "es-toolkit";
import { computed, nextTick, onMounted, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { toDesktopAssetUrl as convertFileSrc } from "../../../../foundation/desktop/asset-url";
import UiOutlineRail, { type UiOutlineItem } from "../../../../shared/ui/UiOutlineRail.vue";
import UiScrollEdgeFade from "../../../../shared/ui/UiScrollEdgeFade.vue";
import { knowledgeLocationLabel } from "../../model/knowledge/location-label";
import type { KnowledgeLocator } from "../../model/knowledge/schema/chunk";
import type { KnowledgeChunk } from "../../model/knowledge/schema/persisted-chunk";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { projectDocumentBlocks, type DocumentRenderBlock } from "../document-block-projection";
import SpaceDocumentBlock from "./SpaceDocumentBlock.vue";
import SpaceReaderProseToolbar from "./SpaceReaderProseToolbar.vue";
import { useReaderTypography } from "./use-reader-typography";
import { useVirtualizedBlockFind } from "./use-virtualized-block-find";

const props = defineProps<{
  node: SpaceCanvasNode;
  chunks: readonly KnowledgeChunk[];
  loading: boolean;
  locator?: KnowledgeLocator | undefined;
  locateNonce?: number | undefined;
  quote?: string | undefined;
}>();

const { t } = useI18n();
const typography = useReaderTypography();
const scroller = useTemplateRef<HTMLDivElement>("scroller");
const blocks = computed(() => projectDocumentBlocks(props.chunks, props.node.data));
const figures = computed(() =>
  props.node.data.kind === "file"
    ? (props.node.data.documentCoverage?.resources ?? []).map((r) => ({
        id: r.id,
        src: convertFileSrc(r.path),
      }))
    : [],
);

let measureEpoch = 0;
const virtualizer = useVirtualizer(
  computed(() => ({
    count: blocks.value.length,
    getScrollElement: () => scroller.value,
    estimateSize: () => 88,
    overscan: 10,
    gap: 16,
  })),
);
const virtualItems = computed(() => virtualizer.value.getVirtualItems());
const paddingTop = computed(() => virtualItems.value[0]?.start ?? 0);
const paddingBottom = computed(() => {
  const items = virtualItems.value;
  if (!items.length) return 0;
  return Math.max(0, virtualizer.value.getTotalSize() - items[items.length - 1]!.end);
});

function measureBlock(el: unknown) {
  if (!(el instanceof HTMLElement) || el.offsetHeight === 0) return;
  const key = `${el.dataset.index}:${measureEpoch}`;
  if (el.dataset.measured === key) return;
  el.dataset.measured = key;
  virtualizer.value.measureElement(el);
}

watch([() => typography.proseStyle.value, () => blocks.value.length], () => {
  measureEpoch += 1;
  void nextTick(() => virtualizer.value.measure());
});

function anchorLabel(block: DocumentRenderBlock): string | undefined {
  if (block.slideNumber !== undefined) return `#${block.slideNumber}`;
  return block.kind === "heading" ? block.text : block.sectionLabel;
}

const outlineItems = computed<readonly UiOutlineItem[]>(() => {
  const items = uniqBy(
    blocks.value.flatMap((block): UiOutlineItem[] => {
      const label = anchorLabel(block);
      return label ? [{ id: String(block.chunkIndex), label, level: block.kind === "heading" ? 1 : 2 }] : [];
    }),
    (item) => item.label,
  );
  return items.length > 1 ? items : [];
});

const pinnedOutlineId = shallowRef<string>();
const activeOutlineId = computed(() => {
  if (pinnedOutlineId.value) return pinnedOutlineId.value;
  if (!outlineItems.value.length) return undefined;
  const firstVisibleBlockIndex = virtualItems.value[0]?.index ?? 0;
  const visibleChunk = blocks.value[firstVisibleBlockIndex]?.chunkIndex ?? 0;
  let active = outlineItems.value[0]?.id;
  for (const item of outlineItems.value) {
    if (Number(item.id) <= visibleChunk) active = item.id;
    else break;
  }
  return active;
});

function scrollToBlockIndex(blockIndex: number, align: "start" | "center" = "center") {
  if (blockIndex < 0 || blockIndex >= blocks.value.length) return;
  virtualizer.value.scrollToIndex(blockIndex, { align, behavior: "smooth" });
}

const find = useVirtualizedBlockFind({
  texts: computed(() => blocks.value.map((block) => block.text)),
  scrollToIndex: (index) => scrollToBlockIndex(index, "center"),
});
const activeFindBlockIndex = find.activeMatchBlockIndex;

const activeChunkIndex = computed(() => {
  if (props.locator) {
    const targetLabel = knowledgeLocationLabel(props.locator);
    const byLoc = blocks.value.find(
      (b) => knowledgeLocationLabel({ sourceRevision: "current", location: b.location }) === targetLabel,
    );
    if (byLoc) return byLoc.chunkIndex;
  }
  const needle = props.quote?.trim();
  return needle ? (blocks.value.find((b) => b.text.includes(needle))?.chunkIndex ?? -1) : -1;
});

function scrollToChunk(chunkIndex: string | number) {
  const numeric = Number(chunkIndex);
  const blockIndex = blocks.value.findIndex((block) => block.chunkIndex === numeric);
  if (blockIndex < 0) return;
  pinnedOutlineId.value = String(chunkIndex);
  scrollToBlockIndex(blockIndex, "start");
}

async function locateActiveChunk() {
  if (activeChunkIndex.value < 0) return;
  const blockIndex = blocks.value.findIndex((block) => block.chunkIndex === activeChunkIndex.value);
  if (blockIndex < 0) return;
  await nextTick();
  scrollToBlockIndex(blockIndex, "center");
  await nextTick();
  const el = scroller.value?.querySelector<HTMLElement>(`[data-chunk-index="${activeChunkIndex.value}"]`);
  const mark = el?.querySelector<HTMLElement>("mark[data-citation-mark]");
  if (mark) mark.scrollIntoView({ behavior: "smooth", block: "center" });
}

onMounted(() => void locateActiveChunk());
watch(
  () => props.node.id,
  () => {
    pinnedOutlineId.value = undefined;
    find.reset();
  },
);
watch(
  () => [props.locator, props.quote, props.locateNonce, blocks.value.length] as const,
  () => void locateActiveChunk(),
  { flush: "post" },
);
</script>

<template>
  <div
    class="flex h-full min-h-0 flex-col bg-surface-canvas outline-none"
    tabindex="-1"
    @keydown="find.onKeyDown"
  >
    <SpaceReaderProseToolbar :find="find" :typography="typography" />
    <div class="relative flex min-h-0 flex-1 overflow-hidden">
      <div
        ref="scroller"
        class="min-h-0 flex-1 overflow-y-auto bg-surface-raised pt-7 pr-12 pb-14 pl-8"
        @wheel.passive="pinnedOutlineId = undefined"
        @pointerdown.passive="pinnedOutlineId = undefined"
      >
        <div
          v-if="blocks.length"
          class="reader-prose mx-auto max-w-[66ch] space-y-4"
          :style="typography.proseStyle.value"
        >
          <div
            class="space-y-4"
            :style="{ paddingTop: `${paddingTop}px`, paddingBottom: `${paddingBottom}px` }"
          >
            <div
              v-for="vItem in virtualItems"
              :key="blocks[vItem.index]!.id"
              :ref="measureBlock"
              :data-index="vItem.index"
              :data-reader-find-active="activeFindBlockIndex === vItem.index ? '' : undefined"
            >
              <SpaceDocumentBlock
                :block="blocks[vItem.index]!"
                :show-slide-header="
                  blocks[vItem.index]!.slideNumber !== undefined &&
                  (vItem.index === 0 ||
                    blocks[vItem.index - 1]?.slideNumber !== blocks[vItem.index]!.slideNumber)
                "
                :show-section-label="
                  Boolean(
                    blocks[vItem.index]!.sectionLabel &&
                    blocks[vItem.index]!.kind !== 'heading' &&
                    (vItem.index === 0 ||
                      blocks[vItem.index - 1]?.sectionLabel !== blocks[vItem.index]!.sectionLabel),
                  )
                "
                :active="blocks[vItem.index]!.chunkIndex === activeChunkIndex"
                :exact-quote="blocks[vItem.index]!.chunkIndex === activeChunkIndex ? quote : undefined"
              />
            </div>
          </div>
          <div
            v-if="figures.length"
            data-reader-ignore-selection
            class="grid grid-cols-2 gap-3 border-t border-stroke-divider pt-4"
          >
            <img
              v-for="figure in figures"
              :key="figure.id"
              :src="figure.src"
              alt=""
              class="max-h-48 w-full rounded-lg border border-stroke-divider bg-surface-control object-contain"
              decoding="async"
              loading="lazy"
            />
          </div>
        </div>
        <p
          v-else-if="!loading"
          data-reader-ignore-selection
          class="p-6 text-center text-caption text-fg-tertiary select-none"
        >
          {{ t("spaces.conversation.sourcePeek.noText") }}
        </p>
      </div>
      <UiScrollEdgeFade surface="raised" />
      <UiOutlineRail
        :items="outlineItems"
        :active-id="activeOutlineId"
        :label="t('spaces.inspector.reader.outline')"
        @select="scrollToChunk"
      />
    </div>
  </div>
</template>

<style src="./reader-prose.css"></style>
