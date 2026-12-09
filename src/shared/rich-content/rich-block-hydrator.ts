import type * as katexModule from "katex";

import { renderMermaidDiagram } from "./mermaid-renderer";
import { createMermaidStage, type MermaidStageHandle } from "./mermaid-stage";
import { hydrateContainerImageGroups } from "./rich-image-group-hydrator";

const KATEX_OPTIONS = { throwOnError: false, strict: false } as const;
const MATH_SELECTOR = '[data-type="block-math"][data-latex], [data-type="inline-math"][data-latex]';
const mermaidStages = new WeakMap<HTMLElement, MermaidStageHandle>();

let katexLoader: Promise<typeof katexModule> | null = null;

function loadKatex() {
  katexLoader ??= import("katex");
  return katexLoader;
}

function isDarkDocumentTheme(): boolean {
  return document.documentElement.dataset.theme === "dark";
}

/** Hydrates `[data-type="block-math"]` and `[data-type="inline-math"]` elements with KaTeX in place. */
async function hydrateContainerMath(container: HTMLElement): Promise<void> {
  if (container.querySelectorAll(MATH_SELECTOR).length === 0) return;
  const { render } = await loadKatex();
  for (const el of container.querySelectorAll<HTMLElement>(MATH_SELECTOR)) {
    const latex = (el.dataset.latex ?? "").trim();
    if (el.dataset.katexRendered === latex && el.childNodes.length > 0) continue;
    el.dataset.katexRendered = latex;
    if (!latex) {
      el.replaceChildren();
      continue;
    }
    try {
      render(latex, el, { ...KATEX_OPTIONS, displayMode: el.dataset.type === "block-math" });
    } catch {
      el.textContent = latex;
    }
  }
}

function findMermaidHost(pre: HTMLElement): HTMLElement | null {
  const sibling = pre.nextElementSibling;
  return sibling instanceof HTMLElement && sibling.dataset.mermaidHost === "true" ? sibling : null;
}

function removeMermaidHost(host: HTMLElement | null) {
  if (!host) return;
  mermaidStages.get(host)?.destroy();
  mermaidStages.delete(host);
  host.remove();
}

function attachMermaidHost(
  pre: HTMLElement,
  svgMarkup: string,
  meta: { readonly dark: boolean; readonly themeKey: string; readonly source: string },
) {
  const currentHost = findMermaidHost(pre);
  const host = currentHost ?? document.createElement("div");
  host.dataset.mermaidHost = "true";
  host.className = "ui-mermaid-diagram";
  const compact = Boolean(pre.closest(".canvas-text-prose"));
  let stage = mermaidStages.get(host);
  if (!stage) {
    stage = createMermaidStage(host, { compact });
    mermaidStages.set(host, stage);
  }
  if (!stage.update(svgMarkup, meta.dark)) return;
  if (!currentHost) pre.after(host);
  pre.hidden = true;
  pre.dataset.mermaidTheme = meta.themeKey;
  pre.dataset.mermaidSource = meta.source;
}

function isMermaidUpToDate(pre: HTMLElement, themeKey: string, source: string): boolean {
  if (
    pre.dataset.mermaidTheme === themeKey &&
    pre.dataset.mermaidSource === source &&
    Boolean(findMermaidHost(pre))
  ) {
    return true;
  }
  return pre.dataset.mermaidFailedTheme === themeKey && pre.dataset.mermaidFailedSource === source;
}

async function hydrateMermaidCodeBlock(codeElement: HTMLElement, dark: boolean, themeKey: string) {
  const pre = codeElement.parentElement;
  if (!pre?.isConnected) return;
  const source = (codeElement.dataset.rawCode ?? codeElement.textContent ?? "").trim();
  codeElement.dataset.rawCode = source;
  if (!source || isMermaidUpToDate(pre, themeKey, source)) return;
  const rendered = await renderMermaidDiagram(source, dark);
  if (!pre.isConnected) return;
  if (!rendered.ok) {
    pre.hidden = false;
    pre.dataset.mermaidFailedTheme = themeKey;
    pre.dataset.mermaidFailedSource = source;
    removeMermaidHost(findMermaidHost(pre));
    return;
  }
  delete pre.dataset.mermaidFailedTheme;
  delete pre.dataset.mermaidFailedSource;
  attachMermaidHost(pre, rendered.svg, { dark, themeKey, source });
}

/** Destroys mounted Mermaid stage observers and listeners before a container clears or unmounts. */
export function cleanupRichPreviewContainer(container: HTMLElement): void {
  for (const host of container.querySelectorAll<HTMLElement>('[data-mermaid-host="true"]')) {
    mermaidStages.get(host)?.destroy();
    mermaidStages.delete(host);
  }
}

/** Lazily renders `pre > code.language-mermaid` blocks inside a static preview/reading container. */
async function renderContainerMermaidDiagrams(
  container: HTMLElement,
  dark: boolean,
  skipMermaidNodes?: ReadonlySet<Node>,
): Promise<void> {
  for (const orphan of container.querySelectorAll<HTMLElement>('[data-mermaid-host="true"]')) {
    if (orphan.previousElementSibling?.tagName !== "PRE") removeMermaidHost(orphan);
  }
  const codeBlocks = [...container.querySelectorAll<HTMLElement>("pre > code.language-mermaid")].filter(
    (codeElement) => !codeElement.parentElement || !skipMermaidNodes?.has(codeElement.parentElement),
  );
  if (codeBlocks.length === 0) return;
  const themeKey = dark ? "dark" : "light";
  await Promise.all(codeBlocks.map((codeElement) => hydrateMermaidCodeBlock(codeElement, dark, themeKey)));
}

/** Hydrates KaTeX math and lazily renders Mermaid diagrams, loading each engine only when present. */
export async function hydrateRichPreviewContainer(
  container: HTMLElement,
  dark = isDarkDocumentTheme(),
  skipMermaidNodes?: ReadonlySet<Node>,
): Promise<void> {
  hydrateContainerImageGroups(container);
  await Promise.all([
    hydrateContainerMath(container),
    renderContainerMermaidDiagrams(container, dark, skipMermaidNodes),
  ]);
}
