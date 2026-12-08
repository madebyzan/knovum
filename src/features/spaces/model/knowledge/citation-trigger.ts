export const KNOVUM_CITATION_LINK_PREFIX = "https://knovum.local/cite/";

const CITATION_LINK_SELECTOR = `a[href^="${KNOVUM_CITATION_LINK_PREFIX}"]`;
const CITATION_TRIGGER_SELECTOR = `[data-citation-index], ${CITATION_LINK_SELECTOR}`;

export interface CitationTriggerMatch {
  readonly element: HTMLElement;
  readonly index: number;
}

/** Parses a positive citation ordinal from an internal `https://knovum.local/cite/{n}` URI. */
export function parseCitationLinkIndex(href: string | null): number | undefined {
  if (!href?.startsWith(KNOVUM_CITATION_LINK_PREFIX)) return undefined;
  const raw = href.slice(KNOVUM_CITATION_LINK_PREFIX.length);
  if (!/^[1-9]\d*$/u.test(raw)) return undefined;
  const index = Number(raw);
  return Number.isSafeInteger(index) ? index : undefined;
}

/** Resolves any inline citation trigger (Markdown pill or PDF/DOCX/HTML citation link) from an event target. */
export function findCitationTrigger(target: EventTarget | null): CitationTriggerMatch | undefined {
  if (!(target instanceof Element)) return undefined;
  const element = target.closest<HTMLElement>(CITATION_TRIGGER_SELECTOR);
  if (!element) return undefined;
  const rawIndex = element.getAttribute("data-citation-index");
  if (rawIndex !== null) {
    const index = Number(rawIndex);
    return Number.isInteger(index) && index > 0 ? { element, index } : undefined;
  }
  const index = parseCitationLinkIndex(element.getAttribute("href"));
  return index !== undefined ? { element, index } : undefined;
}

/** Strips default raw-URL browser tooltips on rendered citation links so Knovum's preview card owns hover UI. */
export function sanitizeCitationLinkElements(root: ParentNode | null): void {
  if (!root) return;
  for (const link of root.querySelectorAll<HTMLAnchorElement>(CITATION_LINK_SELECTOR)) {
    link.removeAttribute("title");
    link.dataset.readerIgnoreSelection = "";
  }
}
