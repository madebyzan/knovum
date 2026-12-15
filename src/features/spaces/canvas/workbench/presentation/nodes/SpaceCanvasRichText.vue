<script setup lang="ts">
import { computed, nextTick, useTemplateRef, watch } from "vue";

import { useDocumentTheme } from "../../../../../../shared/dom/use-document-theme";
import { hydrateRichPreviewContainer } from "../../../../../../shared/rich-content/rich-block-hydrator";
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
const html = computed(() => canvasTextHtml(props.content, props.kind, props.wikiLinkResolver));
const containsMermaid = computed(() => html.value.includes("language-mermaid"));

async function hydrate() {
  await nextTick();
  if (root.value) void hydrateRichPreviewContainer(root.value);
}

watch([root, html], () => void hydrate(), { immediate: true, flush: "post" });

watch(theme, () => {
  if (containsMermaid.value && root.value) void hydrate();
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
