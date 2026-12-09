<script setup lang="ts">
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/vue-3";
import { computed, inject, useTemplateRef } from "vue";

import { nodeIcon } from "../../canvas/host/presentation/node-icon";
import { openSpaceNode } from "../../session/canvas/selection-actions";
import { useSpaceStore } from "../../session/space-store";
import { WIKILINK_EDITOR_ACTIONS_KEY } from "../wikilink-editor-actions";

const props = defineProps<NodeViewProps>();
const store = useSpaceStore();
const editorActions = inject(WIKILINK_EDITOR_ACTIONS_KEY, undefined);
const chipRef = useTemplateRef<HTMLElement>("chipRef");

const targetNodeId = computed(() => {
  const raw = props.node.attrs.targetNodeId;
  return typeof raw === "string" && raw.trim() ? raw.trim() : null;
});
const targetTitle = computed(() => {
  const raw = props.node.attrs.targetTitle;
  return typeof raw === "string" ? raw : "";
});
const alias = computed(() => {
  const raw = props.node.attrs.alias;
  return typeof raw === "string" && raw.trim() ? raw.trim() : null;
});

const resolvedNode = computed(() =>
  targetNodeId.value
    ? store.nodeById.get(targetNodeId.value)
    : store.uniqueNodeByTitleNorm.get(targetTitle.value.trim().toLowerCase()),
);

const linkState = computed<"resolved" | "missing" | "unresolved">(() => {
  if (resolvedNode.value) return "resolved";
  return targetNodeId.value ? "missing" : "unresolved";
});

const displayLabel = computed(() => {
  if (alias.value) return alias.value;
  const liveTitle = resolvedNode.value?.data.title.trim();
  return liveTitle || targetTitle.value;
});

async function activateLink(openInPeek: boolean) {
  if (resolvedNode.value) {
    editorActions?.dismissPopover();
    if (openInPeek) {
      editorActions?.openSourcePeek(resolvedNode.value.id);
      return;
    }
    await openSpaceNode(resolvedNode.value);
    return;
  }
  if (chipRef.value) editorActions?.pinPopover(chipRef.value, false);
}

async function handleClick(event: MouseEvent) {
  if (globalThis.getSelection()?.toString()) return;
  event.preventDefault();
  event.stopPropagation();
  await activateLink(event.metaKey || event.ctrlKey);
}

async function handleKeyActivate(event: KeyboardEvent) {
  await activateLink(event.metaKey || event.ctrlKey);
}

function handleContextMenu(event: MouseEvent) {
  if (!props.editor.isEditable || !chipRef.value) return;
  event.preventDefault();
  event.stopPropagation();
  editorActions?.pinPopover(chipRef.value, true);
}
</script>

<template>
  <NodeViewWrapper as="span" class="space-wikilink-wrapper inline">
    <span
      ref="chipRef"
      role="link"
      tabindex="0"
      data-testid="tiptap-wikilink"
      :data-wikilink-state="linkState"
      :data-wikilink-node-id="resolvedNode?.id"
      :data-wikilink-title="targetTitle"
      :data-wikilink-alias="alias ?? undefined"
      class="space-wikilink inline cursor-pointer rounded-xs px-0.5 transition-colors duration-100 ease-standard outline-none focus-visible:bg-surface-selected"
      :class="
        linkState === 'resolved'
          ? 'font-medium text-fg-primary hover:bg-surface-control'
          : 'text-fg-tertiary hover:bg-surface-control/75 hover:text-fg-secondary'
      "
      @click="handleClick"
      @keydown.enter.stop.prevent="handleKeyActivate"
      @keydown.space.stop.prevent="handleKeyActivate"
      @contextmenu="handleContextMenu"
    >
      <component
        :is="nodeIcon(resolvedNode.data.kind)"
        v-if="resolvedNode"
        class="mr-0.5 inline-block size-[0.86em] align-[-0.12em] text-fg-tertiary"
        :stroke-width="1.65"
        aria-hidden="true"
      />{{ displayLabel }}
    </span>
  </NodeViewWrapper>
</template>
