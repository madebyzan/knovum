<script setup lang="ts">
import { useMutationObserver } from "@vueuse/core";
import { computed, nextTick, useTemplateRef, watch } from "vue";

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
const html = computed(() => canvasTextHtml(props.content, props.kind, props.wikiLinkResolver));

async function hydrate() {
  await nextTick();
  if (root.value) void hydrateRichPreviewContainer(root.value);
}

watch([root, html], () => void hydrate(), { immediate: true, flush: "post" });

useMutationObserver(
  () => document.documentElement,
  () => {
    if (root.value?.querySelector("pre > code.language-mermaid")) void hydrate();
  },
  { attributes: true, attributeFilter: ["data-theme"] },
);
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
