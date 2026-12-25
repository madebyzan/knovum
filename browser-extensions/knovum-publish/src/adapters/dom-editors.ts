import { hasCdpBridge, invokeCdp } from "./cdp-bridge";
import {
  copyFallbackToClipboard,
  recordFillResult,
  setControlledInputValue,
  sleep,
  waitForAnySelector,
} from "./dom-primitives";

function normalizeForVerification(raw: string): string {
  return raw.replace(/^#{1,6}\s+/gmu, "").replace(/[*_`>~]/gu, "").replace(/\s+/gu, "").trim();
}

function readElementText(el: HTMLElement): string {
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) return el.value;
  return el.innerText || el.textContent || "";
}

/** Verifies full-content arrival (head + tail + length ratio) so truncated fills are escalated. */
export function contentLanded(el: HTMLElement, expectedText: string, beforeText: string): boolean {
  const current = normalizeForVerification(readElementText(el));
  if (!current) return false;
  const expected = normalizeForVerification(expectedText);
  if (!expected) return current.length > 0;
  if (expected.length <= 24) return current.includes(expected);
  const head = expected.slice(0, 14);
  const tail = expected.slice(-14);
  const lengthOk = current.length >= Math.floor(expected.length * 0.8);
  return current.includes(head) && current.includes(tail) && lengthOk && current !== beforeText;
}

function selectAllContents(doc: Document, el: HTMLElement): void {
  try {
    const selection = doc.getSelection();
    if (!selection) return;
    const range = doc.createRange();
    range.selectNodeContents(el);
    selection.removeAllRanges();
    selection.addRange(range);
  } catch {
    // Selection setup is best-effort.
  }
}

async function clearAndFocusEditor(doc: Document, el: HTMLElement): Promise<void> {
  const hadContent = readElementText(el).trim().length > 0;
  el.click();
  el.focus();
  if (hadContent && hasCdpBridge()) {
    await invokeCdp({ kind: "selectAllDelete" });
    await sleep(40);
    if (readElementText(el).trim().length === 0) return;
  }
  selectAllContents(doc, el);
  try {
    el.dispatchEvent(new InputEvent("beforeinput", { bubbles: true, cancelable: true, composed: true, inputType: "deleteByCut" }));
  } catch {
    // Ignore unsupported InputEvent options.
  }
  if (readElementText(el).trim().length > 0 && typeof doc.execCommand === "function") {
    try {
      selectAllContents(doc, el);
      doc.execCommand("selectAll", false);
      doc.execCommand("delete", false);
    } catch {
      // Selection already set above.
    }
  }
  if (hadContent) await sleep(50);
}

async function tryCdpInsertOrPaste(
  doc: Document,
  el: HTMLElement,
  html: string,
  plainText: string,
  beforeText: string,
): Promise<boolean> {
  if (!hasCdpBridge()) return false;
  await clearAndFocusEditor(doc, el);
  if (html) {
    const copied = await copyFallbackToClipboard(html, plainText);
    if (copied && (await invokeCdp({ kind: "paste" }))) {
      await sleep(120);
      if (contentLanded(el, plainText, beforeText)) return true;
    }
    return false;
  }
  if (await invokeCdp({ kind: "insertText", text: plainText })) {
    await sleep(60);
    return contentLanded(el, plainText, beforeText);
  }
  return false;
}

function dispatchSyntheticPaste(el: HTMLElement, html: string, plainText: string): void {
  try {
    const dt = new DataTransfer();
    if (html) dt.setData("text/html", html);
    dt.setData("text/plain", plainText);
    el.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, composed: true, clipboardData: dt }));
  } catch {
    // Fall through to execCommand / direct tiers.
  }
}

async function applyExecCommandInsert(doc: Document, el: HTMLElement, html: string, plainText: string): Promise<void> {
  try {
    await clearAndFocusEditor(doc, el);
    if (typeof doc.execCommand === "function") {
      doc.execCommand(html ? "insertHTML" : "insertText", false, html || plainText);
    }
  } catch {
    // Continue to fallback.
  }
  el.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, inputType: "insertFromPaste" }));
}

function applyDirectFallback(el: HTMLElement, html: string, plainText: string, beforeText: string): void {
  try {
    el.focus();
    el.dispatchEvent(new InputEvent("beforeinput", { bubbles: true, cancelable: true, composed: true, inputType: "insertText", data: plainText }));
  } catch {
    // Ignore unsupported InputEvent options.
  }
  if (!contentLanded(el, plainText, beforeText)) {
    if (html) el.innerHTML = html;
    else el.textContent = plainText;
  }
  el.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, inputType: "insertText" }));
}

export async function pasteRichContent(doc: Document, el: HTMLElement, html: string, plainText: string): Promise<boolean> {
  const beforeText = normalizeForVerification(readElementText(el));
  if (await tryCdpInsertOrPaste(doc, el, html, plainText, beforeText)) return true;
  await clearAndFocusEditor(doc, el);
  dispatchSyntheticPaste(el, html, plainText);
  await sleep(100);
  if (contentLanded(el, plainText, beforeText)) return true;
  await applyExecCommandInsert(doc, el, html, plainText);
  await sleep(100);
  if (contentLanded(el, plainText, beforeText)) return true;
  applyDirectFallback(el, html, plainText, beforeText);
  await sleep(50);
  return contentLanded(el, plainText, beforeText);
}

/** ProseMirror, TipTap, and Lexical editors prefer trusted CDP input/paste first, then execCommand. */
export async function execRichContent(doc: Document, el: HTMLElement, html: string, plainText: string): Promise<boolean> {
  const beforeText = normalizeForVerification(readElementText(el));
  if (await tryCdpInsertOrPaste(doc, el, html, plainText, beforeText)) return true;
  await applyExecCommandInsert(doc, el, html, plainText);
  await sleep(120);
  if (contentLanded(el, plainText, beforeText)) return true;
  return pasteRichContent(doc, el, html, plainText);
}

interface Cm5Like {
  setValue: (v: string) => void;
}
interface Cm6ViewLike {
  state: { doc: { length: number } };
  dispatch: (tr: { changes: { from: number; to: number; insert: string } }) => void;
}

function trySetCodeMirror5(el: HTMLElement, markdown: string): boolean {
  const host = el.closest<HTMLElement>(".CodeMirror") ?? el;
  const cm =
    (el as unknown as { CodeMirror?: Cm5Like }).CodeMirror ??
    (host as unknown as { CodeMirror?: Cm5Like }).CodeMirror;
  if (!cm || typeof cm.setValue !== "function") return false;
  cm.setValue(markdown);
  return true;
}

function trySetCodeMirror6(el: HTMLElement, markdown: string): boolean {
  const host = el.closest<HTMLElement>(".cm-editor") ?? el;
  const view =
    (el as unknown as { cmView?: { view?: Cm6ViewLike } }).cmView?.view ??
    (host as unknown as { cmView?: { view?: Cm6ViewLike } }).cmView?.view;
  if (!view || typeof view.dispatch !== "function") return false;
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: markdown } });
  return true;
}

async function tryPasteCodeMirror5Textarea(doc: Document, el: HTMLElement, markdown: string): Promise<boolean> {
  if (!(el instanceof HTMLTextAreaElement) || !el.closest(".CodeMirror")) return false;
  el.focus();
  if (hasCdpBridge()) {
    await invokeCdp({ kind: "selectAllDelete" });
    if (await invokeCdp({ kind: "insertText", text: markdown })) {
      await sleep(60);
      return true;
    }
  }
  const isMac = doc.defaultView?.navigator?.platform?.includes("Mac") ?? false;
  el.dispatchEvent(new KeyboardEvent("keydown", { key: "a", code: "KeyA", keyCode: 65, which: 65, metaKey: isMac, ctrlKey: !isMac, bubbles: true, cancelable: true }));
  dispatchSyntheticPaste(el, "", markdown);
  await sleep(100);
  return true;
}

export async function setMarkdownEditorValue(doc: Document, el: HTMLElement, markdown: string): Promise<boolean> {
  if (trySetCodeMirror5(el, markdown)) return true;
  if (trySetCodeMirror6(el, markdown)) return true;
  if (await tryPasteCodeMirror5Textarea(doc, el, markdown)) return true;
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
    return setControlledInputValue(el, markdown);
  }
  return pasteRichContent(doc, el, "", markdown);
}

export async function fillMarkdownBodyField(options: {
  doc: Document;
  selectors: readonly string[];
  markdown: string;
  filled: string[];
  missing: string[];
  timeoutMs?: number;
}): Promise<HTMLElement | null> {
  const editorEl = await waitForAnySelector<HTMLElement>(options.doc, options.selectors, options.timeoutMs ?? 8_000);
  const ok = editorEl ? await setMarkdownEditorValue(options.doc, editorEl, options.markdown) : false;
  recordFillResult(ok, "markdown", options.filled, options.missing);
  return editorEl;
}
