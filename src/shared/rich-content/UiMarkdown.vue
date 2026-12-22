<script setup lang="ts">
import { useTemplateRef, type HTMLAttributes } from "vue";

import { linkDestination } from "../contracts/link-destination";
import { cn } from "../ui/cn";
import type { MarkdownCitations, MarkdownWikiLinks } from "./markdown/renderer";
import { useMarkdownPaint } from "./use-markdown-paint";

const props = defineProps<{
  /** Markdown source; text appended to it renders incrementally, so streamed answers format live. */
  content: string;
  /** Renders `[Cn]` markers whose index is listed as citation buttons. */
  citations?: MarkdownCitations;
  /** Keeps links to local files and reports a press on one through `link`; read once, at mount. */
  localLinks?: boolean;
  /** Renders `[[Target]]` / `[[Target|Alias]]` wiki links; read once, at mount. */
  wikiLinks?: MarkdownWikiLinks;
  /** Lowercased titles of resolvable WikiLink targets; unresolved titles render dashed and static. */
  resolvedWikiLinks?: ReadonlySet<string> | undefined;
  class?: HTMLAttributes["class"];
}>();
const emit = defineEmits<{ cite: [index: number]; link: [href: string]; wikilink: [targetTitle: string] }>();

const root = useTemplateRef<HTMLDivElement>("root");
useMarkdownPaint(
  root,
  () => ({
    content: props.content,
    citations: props.citations,
    resolvedWikiLinks: props.resolvedWikiLinks,
  }),
  {
    localLinks: props.localLinks,
    wikiLinks: props.wikiLinks,
  },
);

function pressLocalLink(event: MouseEvent, target: Element) {
  if (!props.localLinks) return;
  const href = target.closest("a[href]")?.getAttribute("href");
  if (!href || linkDestination(href) !== "local") return;
  event.preventDefault();
  emit("link", href);
}

function press(event: MouseEvent) {
  if (globalThis.getSelection()?.toString()) return;
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;
  const citation = target.closest("[data-citation-index]:not([data-citation-preview])");
  if (citation) {
    emit("cite", Number(citation.getAttribute("data-citation-index")));
    return;
  }
  const wikilinkTitle = target.closest("[data-wikilink-target]")?.getAttribute("data-wikilink-target");
  if (wikilinkTitle) {
    emit("wikilink", wikilinkTitle);
    return;
  }
  pressLocalLink(event, target);
}
</script>

<template>
  <div
    ref="root"
    :class="cn('ui-markdown text-body leading-relaxed select-text', props.class)"
    @click="press"
  />
</template>

<style scoped src="./markdown/content.css"></style>
