<script setup lang="ts">
import { computed, nextTick, onScopeDispose, useTemplateRef, watch } from "vue";

import { useDocumentTheme } from "../../../../../../shared/dom/use-document-theme";
import {
  cleanupRichPreviewContainer,
  hydrateRichPreviewContainer,
} from "../../../../../../shared/rich-content/rich-block-hydrator";
import type { TiptapJsonNode } from "../../../../model/tiptap-document";
import { canvasTextHtml, type WikiLinkHtmlResolver } from "../../../../rich-text/canvas-text-html";

const props = defineProps<{
  content: TiptapJsonNode;
  empty: boolean;
  kind: "note" | "text";
  placeholder: string;
  wikiLinkResolver?: WikiLinkHtmlResolver | undefined;
}>();
const root = useTemplateRef<HTMLElement>("root");
const { theme } = useDocumentTheme();
const html = computed(() =>
  props.empty ? "" : canvasTextHtml(props.content, props.kind, props.wikiLinkResolver),
);
const containsMermaid = computed(() => !props.empty && html.value.includes("language-mermaid"));

async function hydrate() {
  if (props.empty) return;
  await nextTick();
  const element = root.value;
  if (!element || props.empty) return;
  cleanupRichPreviewContainer(element);
  void hydrateRichPreviewContainer(element);
}

watch([root, html, () => props.empty], () => void hydrate(), { immediate: true, flush: "post" });

watch(theme, () => {
  if (containsMermaid.value && root.value) void hydrate();
});

onScopeDispose(() => {
  if (root.value) cleanupRichPreviewContainer(root.value);
});
</script>

<template>
  <div
    ref="root"
    class="w-full overflow-hidden wrap-break-word"
    :class="kind === 'note' && 'canvas-text-prose max-h-full leading-normal'"
  >
    <span v-if="empty">{{ placeholder }}</span>
    <!-- sanitized with DOMPurify in canvasTextHtml -->
    <div v-else class="contents" v-html="html" />
  </div>
</template>
