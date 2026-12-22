import type { ShallowRef } from "vue";

import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { openSpaceNode } from "../../session/canvas/selection-actions";
import {
  buildSourceReaderLocator,
  classifyReadableSource,
  defaultSourceLocation,
} from "../../session/source-reader-target";
import { useSpaceStore } from "../../session/space-store";

interface ReadingLinkOptions {
  readonly proseRef: Readonly<ShallowRef<HTMLElement | null>>;
  readonly navigateReader?: ((target: SpaceCanvasNode) => void) | undefined;
}

/** Handles in-document TOC links and WikiLink clicks/keyboards inside the Markdown/Note reading surface. */
export function useMarkdownReadingLinks(options: ReadingLinkOptions) {
  const store = useSpaceStore();

  function handleProseClick(event: MouseEvent) {
    const link =
      event.target instanceof Element
        ? event.target.closest<HTMLAnchorElement>("a.ui-toc-link[href^='#']")
        : null;
    if (!link || !options.proseRef.value) return;
    event.preventDefault();
    const targetId = decodeURIComponent(link.getAttribute("href")?.slice(1) ?? "");
    const headings = options.proseRef.value.querySelectorAll<HTMLElement>("h1, h2, h3, h4, h5, h6");
    const target = Array.from(headings).find((el) => el.id === targetId);
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function openResolvedWikiLink(target: SpaceCanvasNode | undefined) {
    if (!target) return;
    if (options.navigateReader) {
      options.navigateReader(target);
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

  function openSpaceNodeById(nodeId: string) {
    openResolvedWikiLink(store.nodeById.get(nodeId));
  }

  function noteWikiLinkNode(el: Element) {
    const targetNodeId = el.getAttribute("data-target-node-id");
    const targetTitle = el.getAttribute("data-target-title") ?? "";
    return targetNodeId
      ? store.nodeById.get(targetNodeId)
      : store.uniqueNodeByTitleNorm.get(targetTitle.trim().toLowerCase());
  }

  function handleNoteBodyClick(event: MouseEvent) {
    if (globalThis.getSelection()?.toString()) return;
    const el = event.target instanceof Element ? event.target.closest("[data-type='wiki-link']") : null;
    if (el) openResolvedWikiLink(noteWikiLinkNode(el));
  }

  function handleNoteBodyKeyDown(event: KeyboardEvent) {
    if (event.key !== "Enter" && event.key !== " ") return;
    const el = event.target instanceof Element ? event.target.closest("[data-type='wiki-link']") : null;
    if (!el) return;
    event.preventDefault();
    openResolvedWikiLink(noteWikiLinkNode(el));
  }

  return {
    handleProseClick,
    openWikiLinkByTitle,
    openSpaceNodeById,
    handleNoteBodyClick,
    handleNoteBodyKeyDown,
  };
}
