<script setup lang="ts">
import { EditorContent } from "@tiptap/vue-3";
import { provide, shallowRef, toRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { useCitationHover } from "../../canvas/host/citations/use-citation-hover";
import type { MathEditTarget } from "../../rich-text/tiptap-math-rules";
import { convertSelectionToInlineMath } from "../../rich-text/tiptap-math-rules";
import SpaceEditorProblem from "../../session/presentation/SpaceEditorProblem.vue";
import { classifyReadableSource } from "../../session/source-reader-target";
import { useSpaceStore } from "../../session/space-store";
import type { SpaceEditorTab } from "../../session/workbench-tab";
import { createSpaceSlashCallbacks } from "../slash-commands";
import { createEmojiSuggestionController } from "../tiptap-emoji-suggestion";
import { createSlashCommandController } from "../tiptap-slash-command";
import { createWikiLinkSuggestionController } from "../tiptap-wikilink-suggestion";
import { createUntitledTitlePromoter } from "../tiptap-writing-text";
import { useNodeWikiLinks } from "../use-node-wikilinks";
import { useSpaceTiptapEditor } from "../use-space-tiptap-editor";
import { useSpaceTiptapImageDrop } from "../use-space-tiptap-image-drop";
import { useSpaceTiptapWritingTools } from "../use-space-tiptap-writing-tools";
import { useWikiLinkPopover } from "../use-wikilink-popover";
import { WIKILINK_EDITOR_ACTIONS_KEY } from "../wikilink-editor-actions";
import SpaceDocumentBacklinks from "./SpaceDocumentBacklinks.vue";
import SpaceDocumentSource from "./SpaceDocumentSource.vue";
import SpaceTiptapCalloutView from "./SpaceTiptapCalloutView.vue";
import SpaceTiptapCodeBlockView from "./SpaceTiptapCodeBlockView.vue";
import SpaceTiptapEditorialSplitView from "./SpaceTiptapEditorialSplitView.vue";
import SpaceTiptapHeader from "./SpaceTiptapHeader.vue";
import SpaceTiptapImageGroupView from "./SpaceTiptapImageGroupView.vue";
import SpaceTiptapImageView from "./SpaceTiptapImageView.vue";
import SpaceTiptapOverlays from "./SpaceTiptapOverlays.vue";
import SpaceTiptapSourceEditor from "./SpaceTiptapSourceEditor.vue";
import SpaceTiptapTagBar from "./SpaceTiptapTagBar.vue";
import SpaceTiptapTitle from "./SpaceTiptapTitle.vue";
import SpaceTiptapTocView from "./SpaceTiptapTocView.vue";
import SpaceTiptapToggleView from "./SpaceTiptapToggleView.vue";
import SpaceTiptapViewportOverlays from "./SpaceTiptapViewportOverlays.vue";
import SpaceTiptapWikiLinkView from "./SpaceTiptapWikiLinkView.vue";
import { useSpaceTiptapSurface } from "./use-space-tiptap-surface";

const props = defineProps<{ tab: SpaceEditorTab; active: boolean }>();
const store = useSpaceStore();
const { t } = useI18n();
const isActive = toRef(props, "active");
const scrollRoot = useTemplateRef<HTMLElement>("scrollRoot");
const articleHost = useTemplateRef<HTMLElement>("articleHost");
const proseHost = useTemplateRef<HTMLElement>("proseHost");
const titleField = useTemplateRef<InstanceType<typeof SpaceTiptapTitle>>("titleField");
const header = useTemplateRef<InstanceType<typeof SpaceTiptapHeader>>("header");
const viewportOverlays = useTemplateRef<InstanceType<typeof SpaceTiptapViewportOverlays>>("viewportOverlays");
const backlinksPanel = useTemplateRef<InstanceType<typeof SpaceDocumentBacklinks>>("backlinksPanel");
const scrolled = shallowRef(false);
const mathTarget = shallowRef<MathEditTarget | null>(null);
const slashController = createSlashCommandController();
const emojiController = createEmojiSuggestionController();
const wikilinkController = createWikiLinkSuggestionController();
const openMath = (target: MathEditTarget) => (mathTarget.value = target);

const doc = useSpaceTiptapEditor(props.tab, isActive, scrollRoot, {
  nodeViews: {
    codeBlock: SpaceTiptapCodeBlockView,
    callout: SpaceTiptapCalloutView,
    editorialSplit: SpaceTiptapEditorialSplitView,
    image: SpaceTiptapImageView,
    imageGroup: SpaceTiptapImageGroupView,
    tableOfContents: SpaceTiptapTocView,
    toggleBlock: SpaceTiptapToggleView,
    wikiLink: SpaceTiptapWikiLinkView,
  },
  slashExtension: slashController.createExtension(),
  emojiExtension: emojiController.createExtension(),
  wikilinkExtension: wikilinkController.createExtension(),
  wikiLinkResolvers: {
    resolveLiveTitle: (nodeId) => store.nodeById.get(nodeId)?.data.title.trim() || null,
    resolveTitleToNodeId: (title) => store.uniqueNodeByTitleNorm.get(title.trim().toLowerCase())?.id ?? null,
  },
  onOpenAi: () => {
    if (!surface.sourceMode.value) writing.openPrompt();
  },
  onFocusTitle: () => titleField.value?.focusEnd(),
  onEditMath: openMath,
  mathPlaceholders: { block: `Σ  ${t("spaces.richtext.math.emptyBlock")}`, inline: "TeX" },
});
const writing = useSpaceTiptapWritingTools(doc.editor, {
  documentTitle: doc.title,
  promoteTitle: createUntitledTitlePromoter(doc.title, () => titlePlaceholder.value),
});
const surface = useSpaceTiptapSurface({
  active: isActive,
  doc,
  writing,
  onFind: () => header.value?.showSearch(),
  onFocusOutline: () => viewportOverlays.value?.focusOutline(),
});
const { showToolbar, fullWidth, sourceMode, sourceDraft, readOnly, titlePlaceholder } = surface;
slashController.attachCallbacks(createSpaceSlashCallbacks(() => doc.editor.value, writing, openMath));
wikilinkController.attachCallbacks({
  getNodes: () => store.nodes,
  getCurrentNodeId: () => doc.editorNode.value.id,
  createMarkdownNode: async (title) =>
    (await store.addContent({ kind: "markdown", title, text: "" }, undefined, { reveal: false }))[0],
});
const citationHover = useCitationHover(doc.groundedCitations);
const wikilinkPopover = useWikiLinkPopover();
const nodeWikiLinks = useNodeWikiLinks(
  () => store.activeSpaceId,
  () => doc.editorNode.value.id,
  isActive,
);
watch([isActive, sourceMode], ([visible, inSource]) => {
  if (!visible || inSource) {
    citationHover.dismiss();
    wikilinkPopover.dismiss();
  }
});
function openWikiLinkPeek(nodeId: string) {
  const target = store.nodeById.get(nodeId);
  const pane = target && classifyReadableSource(target.data) ? "read" : "info";
  doc.openWikiLinkSource(nodeId, pane);
}
provide(WIKILINK_EDITOR_ACTIONS_KEY, {
  openSourcePeek: openWikiLinkPeek,
  dismissPopover: wikilinkPopover.dismiss,
  pinPopover: wikilinkPopover.pinForElement,
});
const imageDrop = useSpaceTiptapImageDrop(doc.editor, scrollRoot, proseHost, isActive);

function handleEditorPointerOver(event: PointerEvent) {
  citationHover.onBodyPointerOver(event);
  wikilinkPopover.onBodyPointerOver(event);
}

function handleEditorPointerOut(event: PointerEvent) {
  citationHover.onBodyPointerOut(event);
  wikilinkPopover.onBodyPointerOut(event);
}

function handleScroll() {
  scrolled.value = (scrollRoot.value?.scrollTop ?? 0) > 8;
  doc.syncActiveHeading();
}
</script>

<template>
  <section class="absolute inset-0 z-30 flex min-h-0 flex-col bg-surface-canvas">
    <SpaceTiptapHeader
      ref="header"
      :kind="doc.editorNode.value.data.kind"
      :editor="doc.editor.value"
      :active="active"
      :read-only="readOnly"
      :show-toolbar="showToolbar"
      :full-width="fullWidth"
      :source-mode="sourceMode"
      :scrolled="scrolled"
      :word-count="doc.wordCount.value"
      :character-count="doc.characterCount.value"
      :backlink-count="nodeWikiLinks.totalBacklinkCount.value"
      @open-ai="writing.openPrompt()"
      @ask-in-chat="surface.askInChat()"
      @toggle-toolbar="showToolbar = !showToolbar"
      @toggle-full-width="fullWidth = !fullWidth"
      @toggle-source-mode="surface.toggleSourceMode"
      @export-markdown="surface.exportMarkdown"
      @jump-to-backlinks="backlinksPanel?.revealBacklinks()"
    />
    <SpaceEditorProblem
      v-if="doc.error.value"
      :error="doc.error.value"
      @discard="store.discardUnavailableEditorTab(tab.id)"
    />
    <SpaceDocumentSource
      :active="active"
      :target="doc.sourceReadingTarget.value"
      :history="doc.sourceHistory.value"
      :history-index="doc.sourceHistoryIndex.value"
      @close="doc.closeSourceReading"
      @navigate="openWikiLinkPeek"
      @open-reference="doc.openNestedSource"
      @step-history="doc.stepSourceHistory"
      @jump-history="doc.jumpSourceHistory"
      @capture-view-state="doc.updateSourceViewState"
    >
      <div
        ref="scrollRoot"
        class="relative isolate z-0 min-h-0 flex-1 overflow-auto"
        @scroll.passive="handleScroll"
      >
        <article
          ref="articleHost"
          class="relative mx-auto min-h-full w-full px-12 pt-10 pb-44 transition-[max-width] duration-200 sm:px-20"
          :class="fullWidth ? 'max-w-5xl' : 'max-w-[780px]'"
        >
          <SpaceTiptapTitle
            ref="titleField"
            v-model="doc.title.value"
            :disabled="readOnly"
            :label="t('spaces.editor.markdown.title')"
            :placeholder="titlePlaceholder"
            @enter-body="doc.editor.value?.commands.focus('start')"
            @blur="surface.persistDocument"
          />
          <SpaceTiptapTagBar
            :node="doc.editorNode.value"
            :disabled="readOnly"
            @enter-body="doc.editor.value?.commands.focus('start')"
            @focus-title="titleField?.focusEnd()"
          />
          <SpaceTiptapSourceEditor
            v-if="sourceMode"
            v-model="sourceDraft"
            :disabled="readOnly"
            @blur="surface.persistDocument"
          />
          <div v-else-if="doc.editor.value" ref="proseHost" class="relative mt-6">
            <EditorContent
              :editor="doc.editor.value"
              @pointerover="handleEditorPointerOver"
              @pointerout="handleEditorPointerOut"
            />
            <SpaceTiptapOverlays
              :editor="doc.editor.value"
              :writing="writing"
              :article-host="articleHost"
              :prose-host="proseHost"
              :scroll-root="scrollRoot"
              :math-target="mathTarget"
              :drop-active="imageDrop.active.value"
              :drop-indicator-top="imageDrop.dropIndicator.value?.lineTop ?? null"
              @ask-in-chat="(quote) => surface.askInChat(quote)"
              @close-math="mathTarget = null"
              @convert-to-math="doc.editor.value && convertSelectionToInlineMath(doc.editor.value, openMath)"
            />
          </div>
          <SpaceDocumentBacklinks
            ref="backlinksPanel"
            :backlinks="nodeWikiLinks.backlinks.value"
            :unresolved-backlinks="nodeWikiLinks.unresolvedBacklinks.value"
          />
        </article>
      </div>
      <SpaceTiptapViewportOverlays
        ref="viewportOverlays"
        :editor="doc.editor.value"
        :node-id="doc.editorNode.value.id"
        :editable="!readOnly"
        :writing="writing"
        :full-width="fullWidth"
        :source-mode="sourceMode"
        :slash-controller="slashController"
        :emoji-controller="emojiController"
        :wikilink-controller="wikilinkController"
        :citation-hover="citationHover"
        :wikilink-popover="wikilinkPopover"
        :headings="doc.headings.value"
        :active-heading-id="doc.activeHeadingId.value"
        @open-citation="doc.openGroundedCitation"
        @peek-wikilink="openWikiLinkPeek"
        @flush-save="void doc.persist()"
        @reveal-heading="doc.revealHeading"
      />
    </SpaceDocumentSource>
  </section>
</template>

<style scoped>
@import "../space-tiptap-editor.css";
</style>
