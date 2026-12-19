<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { useDocumentTheme } from "../../../../shared/dom/use-document-theme";
import { highlightContainerCodeBlocks } from "../../../../shared/rich-content/code-highlighting/highlighter";
import { hydrateRichPreviewContainer } from "../../../../shared/rich-content/rich-block-hydrator";
import UiMarkdown from "../../../../shared/rich-content/UiMarkdown.vue";
import UiOutlineRail, { type UiOutlineItem } from "../../../../shared/ui/UiOutlineRail.vue";
import UiScrollEdgeFade from "../../../../shared/ui/UiScrollEdgeFade.vue";
import SpaceCitationPreview from "../../canvas/host/citations/SpaceCitationPreview.vue";
import type { KnowledgeLocator } from "../../model/knowledge/schema/chunk";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import type { SpaceMarkdownPayload, SpaceNotePayload } from "../../model/nodes/node-payload";
import type { ReaderViewState } from "../../model/reading/reader-navigation-snapshot";
import { canvasTextHtml } from "../../rich-text/canvas-text-html";
import { openSpaceNode } from "../../session/canvas/selection-actions";
import {
  buildSourceReaderLocator,
  classifyReadableSource,
  defaultSourceLocation,
} from "../../session/source-reader-target";
import { useSpaceStore } from "../../session/space-store";
import { applyProseCitationHighlight } from "../citation-highlight";
import { extractMarkdownHeadings, extractTiptapHeadings } from "../outline-headings";
import { READER_VIEW_STATE_BRIDGE_KEY } from "./reader-view-state-bridge";
import { SOURCE_READER_NAVIGATE_KEY } from "./source-reader-navigation";
import SpaceMarkdownArticleHeader from "./SpaceMarkdownArticleHeader.vue";
import SpaceReaderProseToolbar from "./SpaceReaderProseToolbar.vue";
import { useDomBlockFind } from "./use-dom-block-find";
import { useReaderActiveAnchor } from "./use-reader-active-anchor";
import { useReaderTypography } from "./use-reader-typography";
import { useReadingCitations } from "./use-reading-citations";

const props = defineProps<{
  node: SpaceCanvasNode<SpaceMarkdownPayload | SpaceNotePayload>;
  locator?: KnowledgeLocator | undefined;
  locateNonce?: number | undefined;
  quote?: string | undefined;
  viewState?: ReaderViewState | undefined;
}>();

const { t } = useI18n();
const store = useSpaceStore();
const navigateReader = inject(SOURCE_READER_NAVIGATE_KEY, undefined);
const viewStateBridge = inject(READER_VIEW_STATE_BRIDGE_KEY, undefined);
const { isDark } = useDocumentTheme();
const typography = useReaderTypography();
const scrollerRef = useTemplateRef<HTMLDivElement>("scroller");
const proseRef = useTemplateRef<HTMLElement>("prose");
const find = useDomBlockFind(proseRef);

const isMarkdown = computed(() => props.node.data.kind === "markdown");
const markdownText = computed(() => (props.node.data.kind === "markdown" ? props.node.data.text : ""));
const readingCitations = useReadingCitations(() => props.node);
const noteHtml = computed(() =>
  props.node.data.kind === "note"
    ? canvasTextHtml(props.node.data.tiptapContent, "note", {
        resolveById: (id) => store.nodeById.get(id)?.data,
        resolveByTitle: (title) => store.uniqueNodeByTitleNorm.get(title.trim().toLowerCase())?.data,
      })
    : "",
);
const isEmpty = computed(() =>
  props.node.data.kind === "markdown" ? !props.node.data.text.trim() : !props.node.data.plainText.trim(),
);
const showInlineTitle = computed(() => {
  const title = props.node.data.title.trim().toLowerCase();
  if (!title) return false;
  const raw = props.node.data.kind === "markdown" ? props.node.data.text : props.node.data.plainText;
  const first = raw.split(/\r?\n/u).find((l) => l.trim().length > 0);
  return (
    first
      ?.replace(/^#+\s*/u, "")
      .trim()
      .toLowerCase() !== title
  );
});
const outlineItems = computed<readonly UiOutlineItem[]>(() => {
  const list =
    props.node.data.kind === "markdown"
      ? extractMarkdownHeadings(props.node.data.text)
      : extractTiptapHeadings(props.node.data.tiptapContent);
  return list.length > 1 ? list.map((h) => ({ id: String(h.index), label: h.text, level: h.level })) : [];
});
const outlineAnchor = useReaderActiveAnchor({
  scroller: scrollerRef,
  selector: "[data-reader-prose] h1, [data-reader-prose] h2, [data-reader-prose] h3, [data-reader-prose] h4",
  keyOf: (_el, index) => String(index),
  validIds: () => outlineItems.value.map((item) => item.id),
  sourceKey: () => [props.node.id, markdownText.value, noteHtml.value],
  enabled: () => outlineItems.value.length > 0,
});

const unregisterCapture = viewStateBridge?.registerCapture(() => ({
  kind: "prose",
  scrollTop: Math.max(0, Math.round(scrollerRef.value?.scrollTop ?? 0)),
  ...(outlineAnchor.activeId.value ? { activeHeadingId: outlineAnchor.activeId.value } : {}),
}));
onBeforeUnmount(() => unregisterCapture?.());

function scrollToHeading(id: string) {
  const el = proseRef.value?.querySelectorAll<HTMLElement>("h1, h2, h3, h4").item(Number(id));
  outlineAnchor.scrollTo(id, el);
}
function onProseClick(event: MouseEvent) {
  const link =
    event.target instanceof Element
      ? event.target.closest<HTMLAnchorElement>("a.ui-toc-link[href^='#']")
      : null;
  if (!link || !proseRef.value) return;
  event.preventDefault();
  const targetId = decodeURIComponent(link.getAttribute("href")?.slice(1) ?? "");
  const headings = proseRef.value.querySelectorAll<HTMLElement>("h1, h2, h3, h4, h5, h6");
  const target = Array.from(headings).find((el) => el.id === targetId);
  target?.scrollIntoView({ behavior: "smooth", block: "start" });
}
function openResolvedWikiLink(target: SpaceCanvasNode | undefined) {
  if (!target) return;
  if (navigateReader) {
    navigateReader(target);
    return;
  }
  if (classifyReadableSource(target.data)) {
    store.openSource({
      nodeId: target.id,
      nodeTitle: target.data.title,
      locator: buildSourceReaderLocator(target.data, defaultSourceLocation(target.data)),
    });
    return;
  }
  void openSpaceNode(target);
}
function openWikiLinkByTitle(targetTitle: string) {
  openResolvedWikiLink(store.uniqueNodeByTitleNorm.get(targetTitle.trim().toLowerCase()));
}
function noteWikiLinkNode(el: Element) {
  const targetNodeId = el.getAttribute("data-target-node-id");
  const targetTitle = el.getAttribute("data-target-title") ?? "";
  return targetNodeId
    ? store.nodeById.get(targetNodeId)
    : store.uniqueNodeByTitleNorm.get(targetTitle.trim().toLowerCase());
}
function onNoteBodyClick(event: MouseEvent) {
  if (globalThis.getSelection()?.toString()) return;
  const el = event.target instanceof Element ? event.target.closest("[data-type='wiki-link']") : null;
  if (el) openResolvedWikiLink(noteWikiLinkNode(el));
}
function onNoteBodyKeyDown(event: KeyboardEvent) {
  if (event.key !== "Enter" && event.key !== " ") return;
  const el = event.target instanceof Element ? event.target.closest("[data-type='wiki-link']") : null;
  if (!el) return;
  event.preventDefault();
  openResolvedWikiLink(noteWikiLinkNode(el));
}
async function scrollToTargetPassage() {
  await nextTick();
  if (props.viewState?.kind === "prose" && scrollerRef.value) {
    scrollerRef.value.scrollTop = props.viewState.scrollTop;
    return;
  }
  const heading = props.locator?.location.kind === "markdown" ? props.locator.location.heading : undefined;
  applyProseCitationHighlight(proseRef.value, { heading, quote: props.quote });
}

onMounted(() => void scrollToTargetPassage());
watch(
  [proseRef, markdownText, noteHtml, isDark],
  async ([container]) => {
    if (!container) return;
    await nextTick();
    // UiMarkdown already hydrates rich blocks (Mermaid/KaTeX/image groups) via useMarkdownPaint;
    // avoid duplicate DOM scans for Markdown while still hydrating Note HTML and Shiki code blocks.
    const theme: "light" | "dark" = isDark.value ? "dark" : "light";
    const tasks: Promise<unknown>[] = [highlightContainerCodeBlocks(container, theme)];
    if (!isMarkdown.value) tasks.push(hydrateRichPreviewContainer(container, theme));
    await Promise.all(tasks);
  },
  { immediate: true, flush: "post" },
);
watch(
  () => props.node.id,
  () => find.reset(),
);
watch(
  () =>
    [
      props.node.id,
      props.locator,
      props.quote,
      props.viewState,
      props.locateNonce,
      markdownText.value,
      noteHtml.value,
    ] as const,
  () => void scrollToTargetPassage(),
  { flush: "post" },
);
</script>

<template>
  <div
    class="flex h-full min-h-0 flex-col bg-surface-raised outline-none"
    tabindex="-1"
    @keydown="find.onKeyDown"
  >
    <SpaceReaderProseToolbar :find="find" :typography="typography" />
    <div class="relative flex min-h-0 flex-1 overflow-hidden">
      <div ref="scroller" class="min-h-0 flex-1 overflow-y-auto bg-surface-raised pt-8 pr-14 pb-16 pl-10">
        <article class="mx-auto max-w-[66ch]">
          <h1
            v-if="showInlineTitle"
            data-reader-ignore-selection
            class="mb-2 text-[1.45rem] leading-tight font-semibold tracking-tight break-words text-fg-primary select-none"
          >
            {{ node.data.title }}
          </h1>
          <SpaceMarkdownArticleHeader :node="node" />
          <div
            v-if="!isEmpty"
            ref="prose"
            data-reader-prose
            class="reader-prose select-text"
            :style="typography.proseStyle.value"
            @click="onProseClick"
            @pointerover="readingCitations.hover.onBodyPointerOver"
            @pointerout="readingCitations.hover.onBodyPointerOut"
          >
            <UiMarkdown
              v-if="isMarkdown"
              :content="markdownText"
              :citations="readingCitations.citationMap.value"
              :resolved-wiki-links="store.resolvedTitleSet"
              wiki-links
              class="!text-inherit"
              @cite="readingCitations.openCitationIndex"
              @wikilink="openWikiLinkByTitle"
            />
            <!-- sanitized with DOMPurify in canvasTextHtml -->
            <div v-else v-html="noteHtml" @click="onNoteBodyClick" @keydown="onNoteBodyKeyDown" />
          </div>
          <p
            v-else
            data-reader-ignore-selection
            class="py-10 text-center text-caption text-fg-tertiary select-none"
          >
            {{ t("spaces.conversation.sourcePeek.noText") }}
          </p>
        </article>
      </div>
      <UiScrollEdgeFade surface="raised" />
      <UiOutlineRail
        :items="outlineItems"
        :active-id="outlineAnchor.activeId.value"
        :label="t('spaces.inspector.reader.outline')"
        @select="scrollToHeading"
      />
      <SpaceCitationPreview
        :state="readingCitations.hover.active.value"
        @open="readingCitations.openCitation"
        @preview-enter="readingCitations.hover.onPreviewPointerEnter"
        @preview-leave="readingCitations.hover.onPreviewPointerLeave"
      />
    </div>
  </div>
</template>

<style src="./reader-prose.css"></style>
