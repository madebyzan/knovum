import { useMutationObserver } from "@vueuse/core";
import type { MarkdownIt } from "markdown-it";
import { onScopeDispose, shallowRef, toValue, watchEffect, type MaybeRefOrGetter } from "vue";

import {
  createMarkdownRenderer,
  type MarkdownCitations,
  type MarkdownRendererOptions,
} from "./markdown-renderer";
import { createMarkdownStream, type MarkdownFrame } from "./markdown-stream";
import { cleanupRichPreviewContainer, hydrateRichPreviewContainer } from "./rich-block-hydrator";

const rendererPool = new Map<string, MarkdownIt>();

function sharedMarkdownRenderer(options: MarkdownRendererOptions): MarkdownIt {
  const key = `${options.localLinks ? 1 : 0}:${options.wikiLinks ? 1 : 0}`;
  let renderer = rendererPool.get(key);
  if (!renderer) {
    renderer = createMarkdownRenderer(options);
    rendererPool.set(key, renderer);
  }
  return renderer;
}

interface MarkdownSource {
  content: string;
  citations?: MarkdownCitations | undefined;
  resolvedWikiLinks?: ReadonlySet<string> | undefined;
}

function hasUnclosedCodeFence(markdown: string): boolean {
  return ((markdown.match(/^[ \t]{0,3}(?:```|~~~)/gmu)?.length ?? 0) & 1) === 1;
}

/**
 * Paints Markdown into `root` block by block. Settled blocks are inserted once and never touched
 * again; only the open last block is replaced when the source grows, so an answer streamed one
 * delta at a time re-renders one block per update, and the blocks above it keep their nodes,
 * selection and layout. Blocks are direct children of the root, exactly where a render of the
 * whole document would place them, so the content stylesheet applies unchanged.
 */
export function useMarkdownPaint(
  root: MaybeRefOrGetter<HTMLElement | null>,
  source: () => MarkdownSource,
  options: MarkdownRendererOptions = {},
) {
  const md = sharedMarkdownRenderer(options);
  let citations: MarkdownCitations | undefined;
  let resolvedWikiLinks: ReadonlySet<string> | undefined;
  let render = createMarkdownStream(md);
  let painted = 0;
  let open: ChildNode[] = [];
  const hasMermaid = shallowRef(false);

  function clear(element: HTMLElement) {
    cleanupRichPreviewContainer(element);
    element.replaceChildren();
    painted = 0;
    open = [];
    hasMermaid.value = false;
  }

  useMutationObserver(
    () => (hasMermaid.value ? document.documentElement : null),
    () => {
      const element = toValue(root);
      if (element) void hydrateRichPreviewContainer(element);
    },
    { attributes: true, attributeFilter: ["data-theme"] },
  );

  function paint(element: HTMLElement, frame: MarkdownFrame, unclosedFence: boolean) {
    if (frame.restarted) clear(element);
    for (const node of open) node.remove();
    for (; painted < frame.settled.length; painted += 1)
      element.insertAdjacentHTML("beforeend", frame.settled[painted]!);
    const template = document.createElement("template");
    template.innerHTML = frame.open;
    open = [...template.content.childNodes];
    element.append(template.content);
    const skipMermaidNodes = unclosedFence ? new Set<Node>(open) : undefined;
    void hydrateRichPreviewContainer(element, undefined, skipMermaidNodes);
    const hasHydratableMermaid = [...element.querySelectorAll("pre > code.language-mermaid")].some(
      (code) => !code.parentElement || !skipMermaidNodes?.has(code.parentElement),
    );
    if (hasHydratableMermaid) hasMermaid.value = true;
  }

  watchEffect(
    () => {
      const element = toValue(root);
      const next = source();
      if (!element) return;
      // Citation and WikiLink resolution markers repaint all blocks when their lookup tables change.
      if (next.citations !== citations || next.resolvedWikiLinks !== resolvedWikiLinks) {
        citations = next.citations;
        resolvedWikiLinks = next.resolvedWikiLinks;
        render = createMarkdownStream(md, citations, resolvedWikiLinks);
        clear(element);
      }
      paint(element, render(next.content), hasUnclosedCodeFence(next.content));
    },
    { flush: "post" },
  );

  onScopeDispose(() => {
    const element = toValue(root);
    if (element) cleanupRichPreviewContainer(element);
  });
}
