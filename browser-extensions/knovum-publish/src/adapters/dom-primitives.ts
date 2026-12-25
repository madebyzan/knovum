import type { AdapterFillOutcome } from "./adapter-contract";
import { cdpClickElement } from "./cdp-bridge";

export interface SelectorQueryOptions {
  /** Traverse open Shadow DOM roots (custom elements only). Disabled by default for performance. */
  shadow?: boolean;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function buildAdapterOutcome(
  filledFields: string[],
  missingFields: string[],
  displayName: string,
): AdapterFillOutcome {
  if (filledFields.length === 0) {
    return {
      status: "fallback_copied",
      filledFields,
      missingFields,
      stepMessage: `${displayName}: editor fields were not detected; formatted content copied to clipboard.`,
    };
  }
  const detail =
    missingFields.length > 0
      ? `filled ${filledFields.join(", ")}. Review remaining fields and click Publish.`
      : "ready — review the formatted post and click Publish.";
  return {
    status: "ready_to_publish",
    filledFields,
    missingFields,
    stepMessage: `${displayName}: ${detail}`,
  };
}

function collectShadowMatches<T extends Element>(root: ParentNode, selector: string, acc: T[]): void {
  try {
    const direct = root.querySelectorAll<T>(selector);
    for (let i = 0; i < direct.length; i += 1) acc.push(direct[i]!);
  } catch {
    return;
  }
  // Only custom elements (tag names containing "-") host Shadow DOM on target platforms (Reddit/YouTube).
  const tree = root.querySelectorAll("*");
  for (let i = 0; i < tree.length; i += 1) {
    const node = tree[i]!;
    if (!node.tagName.includes("-")) continue;
    const shadow = (node as HTMLElement).shadowRoot;
    if (shadow) collectShadowMatches(shadow, selector, acc);
  }
}

function isHiddenInline(el: Element): boolean {
  if (!(el instanceof HTMLElement)) return false;
  // File inputs are routinely styled `display: none` behind custom upload triggers.
  if (el instanceof HTMLInputElement && el.type === "file") return false;
  if (el.style.display === "none" || el.style.visibility === "hidden") return true;
  return el.getAttribute("aria-hidden") === "true";
}

function hasVisibleRect(el: Element): boolean {
  if (isHiddenInline(el)) return false;
  if (el instanceof HTMLElement && el.offsetParent !== null) return true;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

export function queryAllShadow<T extends Element = HTMLElement>(root: ParentNode, selector: string): T[] {
  const matches: T[] = [];
  collectShadowMatches(root, selector, matches);
  return matches;
}

function pickPreferredMatch<T extends Element>(
  matches: ArrayLike<T>,
  fallback: T | null,
): { visible: T | null; candidate: T | null } {
  let candidate: T | null = fallback;
  for (let i = 0; i < matches.length; i += 1) {
    const el = matches[i]!;
    if (hasVisibleRect(el)) return { visible: el, candidate };
    if (!candidate && !isHiddenInline(el)) candidate = el;
  }
  return { visible: null, candidate };
}

export function queryFirst<T extends Element = HTMLElement>(
  doc: Document | ParentNode,
  selectors: readonly string[],
  options: SelectorQueryOptions = {},
): T | null {
  let candidate: T | null = null;
  for (const selector of selectors) {
    try {
      const light = pickPreferredMatch<T>(doc.querySelectorAll<T>(selector), candidate);
      if (light.visible) return light.visible;
      candidate = light.candidate;
      if (candidate || !options.shadow) continue;
    } catch {
      continue;
    }
    const shadow = pickPreferredMatch<T>(queryAllShadow<T>(doc, selector), candidate);
    if (shadow.visible) return shadow.visible;
    candidate = shadow.candidate;
  }
  return candidate;
}

export async function waitForAnySelector<T extends Element = HTMLElement>(
  doc: Document,
  selectors: readonly string[],
  timeoutMs = 8_000,
  options: SelectorQueryOptions = {},
): Promise<T | null> {
  const immediate = queryFirst<T>(doc, selectors, options);
  if (immediate) return immediate;

  return new Promise((resolve) => {
    let settled = false;
    let scheduled = false;
    const finish = (el: T | null) => {
      if (settled) return;
      settled = true;
      observer.disconnect();
      clearInterval(poller);
      clearTimeout(timer);
      resolve(el);
    };
    const probe = () => {
      if (settled) return;
      const found = queryFirst<T>(doc, selectors, options);
      if (found) finish(found);
    };
    const scheduleProbe = () => {
      if (settled || scheduled) return;
      scheduled = true;
      setTimeout(() => {
        scheduled = false;
        probe();
      }, 80);
    };
    const observer = new MutationObserver(scheduleProbe);
    const root = doc.body ?? doc.documentElement;
    if (root) {
      observer.observe(root, { childList: true, subtree: true });
    }
    const poller = setInterval(probe, 200);
    const timer = setTimeout(() => finish(queryFirst<T>(doc, selectors, options)), timeoutMs);
  });
}

export function unwrapSectionContainer(html: string): string {
  return html.replace(/^<section\b[^>]*>([\s\S]*)<\/section>\s*$/iu, "$1").trim();
}

export async function trustedClick(el: HTMLElement): Promise<void> {
  const clicked = await cdpClickElement(el);
  if (!clicked) el.click();
}

export function setControlledInputValue(el: HTMLInputElement | HTMLTextAreaElement, value: string): boolean {
  el.click();
  el.focus();
  const prevValue = el.value;
  const proto =
    el.tagName === "TEXTAREA"
      ? globalThis.HTMLTextAreaElement.prototype
      : globalThis.HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
  if (descriptor?.set) {
    descriptor.set.call(el, value);
  } else {
    el.value = value;
  }
  // Reset React's internal value tracker so controlled inputs always fire onChange.
  const tracker = (el as unknown as { _valueTracker?: { setValue: (v: string) => void } })._valueTracker;
  tracker?.setValue(prevValue === value ? "" : prevValue);
  el.dispatchEvent(new Event("input", { bubbles: true, composed: true, cancelable: true }));
  el.dispatchEvent(new Event("change", { bubbles: true, composed: true, cancelable: true }));
  return true;
}

function findButtonByTextOrder(doc: Document, buttonTexts: readonly string[]): HTMLElement | null {
  const root = doc.querySelector("[role='dialog']") ?? doc;
  const allBtns = [...root.querySelectorAll<HTMLButtonElement>("button")];
  for (const target of buttonTexts) {
    const match = allBtns.find(
      (btn) => (btn.textContent ?? "").replace(/\s+/gu, " ").trim() === target && !isHiddenInline(btn),
    );
    if (match) return match;
  }
  return null;
}

export function highlightButtonBySelectorOrText(
  doc: Document,
  selectors: readonly string[],
  buttonTexts: readonly string[] = [],
  options: SelectorQueryOptions = {},
): void {
  const button = queryFirst<HTMLElement>(doc, selectors, options) ?? findButtonByTextOrder(doc, buttonTexts);
  if (!button) return;
  button.scrollIntoView({ behavior: "smooth", block: "center" });
  button.style.outline = "2px solid #2563EB";
  button.style.outlineOffset = "3px";
}

export function highlightPublishButton(
  doc: Document,
  selectors: readonly string[],
  options: SelectorQueryOptions = {},
): void {
  highlightButtonBySelectorOrText(doc, selectors, [], options);
}

export function recordFillResult(ok: boolean, name: string, filled: string[], missing: string[]): void {
  if (ok) filled.push(name);
  else missing.push(name);
}

export async function fillControlledTitleField(options: {
  doc: Document;
  selectors: readonly string[];
  title: string;
  maxLength?: number;
  filled: string[];
  missing: string[];
  shadow?: boolean;
  timeoutMs?: number;
}): Promise<void> {
  if (!options.title) return;
  const el = await waitForAnySelector<HTMLInputElement | HTMLTextAreaElement>(
    options.doc,
    options.selectors,
    options.timeoutMs ?? 8_000,
    { shadow: options.shadow },
  );
  // Use code-point slicing so emoji surrogate pairs are never split in half.
  const value = options.maxLength ? [...options.title].slice(0, options.maxLength).join("") : options.title;
  recordFillResult(
    Boolean(el && setControlledInputValue(el, value)),
    "title",
    options.filled,
    options.missing,
  );
}

export async function copyFallbackToClipboard(html: string, plainText: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof ClipboardItem !== "undefined" && html) {
      const item = new ClipboardItem({
        "text/html": new Blob([html], { type: "text/html" }),
        "text/plain": new Blob([plainText], { type: "text/plain" }),
      });
      await navigator.clipboard.write([item]);
      return true;
    }
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(plainText);
      return true;
    }
  } catch {
    // Document may not be focused.
  }
  return false;
}
