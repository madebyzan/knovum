<script setup lang="ts">
import type { Editor } from "@tiptap/vue-3";
import { computed, shallowRef, useTemplateRef } from "vue";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { toast } from "../../../../shared/ui/toast";
import SpaceCitationPreview from "../../canvas/host/citations/SpaceCitationPreview.vue";
import type { useCitationHover } from "../../canvas/host/citations/use-citation-hover";
import type { GroundedCitation } from "../../model/knowledge/schema/grounded-citation";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { formatWikiLinkDisplay, type WikiLinkAttrs } from "../../rich-text/tiptap-wikilink";
import { isSpaceNodeOpenable, openSpaceNode } from "../../session/canvas/selection-actions";
import { useSpaceStore } from "../../session/space-store";
import type { EmojiSuggestionController } from "../tiptap-emoji-suggestion";
import type { SpaceTiptapHeading } from "../tiptap-outline";
import type { SlashCommandController } from "../tiptap-slash-command";
import { listSpaceAiReferenceCandidates } from "../tiptap-space-references";
import type { WikiLinkSuggestionController } from "../tiptap-wikilink-suggestion";
import type { SpaceTiptapWritingTools } from "../use-space-tiptap-writing-tools";
import type { useWikiLinkPopover } from "../use-wikilink-popover";
import SpaceDocumentOutline from "./SpaceDocumentOutline.vue";
import SpaceTiptapAiComposer from "./SpaceTiptapAiComposer.vue";
import SpaceTiptapEmojiMenu from "./SpaceTiptapEmojiMenu.vue";
import SpaceTiptapSlashMenu from "./SpaceTiptapSlashMenu.vue";
import SpaceTiptapWikiLinkMenu from "./SpaceTiptapWikiLinkMenu.vue";
import SpaceWikiLinkPreview from "./SpaceWikiLinkPreview.vue";

const props = defineProps<{
  editor: Editor | undefined;
  nodeId: string;
  editable: boolean;
  writing: SpaceTiptapWritingTools;
  fullWidth: boolean;
  sourceMode: boolean;
  slashController: SlashCommandController;
  emojiController: EmojiSuggestionController;
  wikilinkController: WikiLinkSuggestionController;
  citationHover: ReturnType<typeof useCitationHover>;
  wikilinkPopover: ReturnType<typeof useWikiLinkPopover>;
  headings: readonly SpaceTiptapHeading[];
  activeHeadingId: string | undefined;
}>();

const emit = defineEmits<{
  openCitation: [citation: GroundedCitation];
  peekWikilink: [nodeId: string];
  flushSave: [];
  revealHeading: [position: number];
}>();

const store = useSpaceStore();
const outline = useTemplateRef<InstanceType<typeof SpaceDocumentOutline>>("outline");
const creatingWikiLink = shallowRef(false);

const aiReferences = computed(() =>
  props.writing.phase.value === "closed" ? [] : listSpaceAiReferenceCandidates(store.nodes, props.nodeId),
);

function resolveWikiLinkPos(trigger: HTMLElement): number | undefined {
  const editor = props.editor;
  if (!editor || editor.isDestroyed) return undefined;
  const host = trigger.closest(".space-wikilink-wrapper") ?? trigger;
  try {
    const rawPos = editor.view.posAtDOM(host, 0);
    for (const candidate of [rawPos, rawPos - 1]) {
      if (candidate >= 0 && editor.state.doc.nodeAt(candidate)?.type.name === "wikiLink") {
        return candidate;
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function handleOpenCitation(citation: GroundedCitation) {
  props.citationHover.dismiss();
  emit("openCitation", citation);
}

function handleOpenWikiLink(node: SpaceCanvasNode) {
  props.wikilinkPopover.dismiss();
  if (isSpaceNodeOpenable(node)) {
    void openSpaceNode(node);
    return;
  }
  emit("peekWikilink", node.id);
}

function handlePeekWikiLink(nodeId: string) {
  props.wikilinkPopover.dismiss();
  emit("peekWikilink", nodeId);
}

function resolveTargetNode(attrs: Partial<WikiLinkAttrs>, targetTitle: string) {
  const existing = attrs.targetNodeId ? store.nodeById.get(attrs.targetNodeId) : undefined;
  if (existing && targetTitle === existing.data.title.trim()) return existing;
  return store.uniqueNodeByTitleNorm.get(targetTitle.toLowerCase());
}

function patchWikiLinkMarkup(trigger: HTMLElement, nextAttrs: WikiLinkAttrs) {
  const editor = props.editor;
  const pos = resolveWikiLinkPos(trigger);
  if (!editor || pos === undefined) return false;
  editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, nextAttrs));
  return true;
}

function handleApplyWikiLinkEdit(payload: {
  trigger: HTMLElement;
  targetTitle: string;
  alias: string | null;
}) {
  const pos = resolveWikiLinkPos(payload.trigger);
  const node = pos !== undefined ? props.editor?.state.doc.nodeAt(pos) : null;
  if (!node) return;
  const resolved = resolveTargetNode(node.attrs as Partial<WikiLinkAttrs>, payload.targetTitle);
  patchWikiLinkMarkup(payload.trigger, {
    targetNodeId: resolved?.id ?? null,
    targetTitle: resolved?.data.title.trim() || payload.targetTitle,
    alias: payload.alias,
  });
  props.wikilinkPopover.dismiss();
}

function bindCreatedWikiLink(trigger: HTMLElement, created: SpaceCanvasNode, fallbackTitle: string) {
  const pos = resolveWikiLinkPos(trigger);
  const node = pos !== undefined ? props.editor?.state.doc.nodeAt(pos) : null;
  if (!node) return;
  patchWikiLinkMarkup(trigger, {
    targetNodeId: created.id,
    targetTitle: created.data.title.trim() || fallbackTitle,
    alias: (node.attrs as Partial<WikiLinkAttrs>).alias ?? null,
  });
  emit("flushSave");
  props.wikilinkPopover.dismiss();
}

async function handleCreateWikiLinkNote(payload: { trigger: HTMLElement; targetTitle: string }) {
  const title = payload.targetTitle.trim();
  if (creatingWikiLink.value || !title || resolveWikiLinkPos(payload.trigger) === undefined) return;
  creatingWikiLink.value = true;
  try {
    const [created] = await store.addContent({ kind: "markdown", title, text: "" }, undefined, {
      reveal: false,
    });
    if (created) bindCreatedWikiLink(payload.trigger, created, title);
  } catch (error) {
    toast.error(getErrorMessage(error));
  } finally {
    creatingWikiLink.value = false;
  }
}

function handleUnlinkWikiLink(trigger: HTMLElement) {
  const editor = props.editor;
  const pos = resolveWikiLinkPos(trigger);
  if (!editor || pos === undefined) return;
  const node = editor.state.doc.nodeAt(pos);
  if (!node) return;
  const attrs = node.attrs as Partial<WikiLinkAttrs>;
  const liveTitle = attrs.targetNodeId ? store.nodeById.get(attrs.targetNodeId)?.data.title.trim() : null;
  const label = formatWikiLinkDisplay(attrs, liveTitle);
  editor.view.dispatch(
    editor.state.tr.replaceWith(pos, pos + node.nodeSize, editor.state.schema.text(label)),
  );
  props.wikilinkPopover.dismiss();
}

defineExpose({ focusOutline: () => void outline.value?.focus() });
</script>

<template>
  <SpaceTiptapAiComposer
    v-if="editor && !sourceMode"
    :editor="editor"
    :writing="writing"
    :references="aiReferences"
    :full-width="fullWidth"
  />
  <SpaceTiptapSlashMenu :controller="slashController" />
  <SpaceTiptapEmojiMenu :controller="emojiController" />
  <SpaceTiptapWikiLinkMenu :controller="wikilinkController" />
  <SpaceCitationPreview
    :state="citationHover.active.value"
    @open="handleOpenCitation"
    @preview-enter="citationHover.onPreviewPointerEnter"
    @preview-leave="citationHover.onPreviewPointerLeave"
  />
  <SpaceWikiLinkPreview
    :state="wikilinkPopover.active.value"
    :editable="editable"
    :creating="creatingWikiLink"
    @open="handleOpenWikiLink"
    @peek="handlePeekWikiLink"
    @enter-edit="wikilinkPopover.enterEdit"
    @cancel-edit="wikilinkPopover.cancelEdit"
    @apply-edit="handleApplyWikiLinkEdit"
    @create-note="handleCreateWikiLinkNote"
    @unlink="handleUnlinkWikiLink"
    @preview-enter="wikilinkPopover.onPreviewPointerEnter"
    @preview-leave="wikilinkPopover.onPreviewPointerLeave"
  />
  <SpaceDocumentOutline
    v-if="!sourceMode"
    ref="outline"
    :headings="headings"
    :active-id="activeHeadingId"
    @select="(pos) => emit('revealHeading', pos)"
  />
</template>
