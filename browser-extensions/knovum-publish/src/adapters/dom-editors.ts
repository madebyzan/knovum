import { recordFillResult, setControlledInputValue, sleep, waitForAnySelector } from "./dom-primitives";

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

function verificationNeedle(plainText: string): string {
  const compact = plainText
    .replace(/^#{1,6}\s+/gmu, "")
    .replace(/[*_`>~]/gu, "")
    .replace(/\s+/gu, " ")
    .trim();
  return compact.slice(0, Math.min(12, compact.length));
}

function contentLanded(el: HTMLElement, plainText: string, beforeText: string): boolean {
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
    return el.value.trim().length > 0;
  }
  const current = (el.textContent ?? "").replace(/\s+/gu, " ").trim();
  if (!current) return false;
  const needle = verificationNeedle(plainText);
  if (!needle) return current.length > 0;
  return (
    current.includes(needle) || (current !== beforeText && current.length >= Math.min(20, needle.length))
  );
}

async function clearAndFocusEditor(doc: Document, el: HTMLElement): Promise<void> {
  const hadContent = (el.textContent ?? "").trim().length > 0;
  el.click();
  el.focus();
  selectAllContents(doc, el);
  try {
    el.dispatchEvent(
      new InputEvent("beforeinput", {
        bubbles: true,
        cancelable: true,
        composed: true,
        inputType: "deleteByCut",
      }),
    );
  } catch {
    // Ignore unsupported InputEvent options.
  }
  if ((el.textContent ?? "").trim().length > 0 && typeof doc.execCommand === "function") {
    try {
      selectAllContents(doc, el);
      doc.execCommand("selectAll", false);
      doc.execCommand("delete", false);
    } catch {
      // Selection already set above.
    }
  }
  // Draft.js / Lexical commit clear state asynchronously on the next frame.
  if (hadContent) await sleep(80);
}

function dispatchSyntheticPaste(el: HTMLElement, html: string, plainText: string): void {
  try {
    const dt = new DataTransfer();
    if (html) dt.setData("text/html", html);
    dt.setData("text/plain", plainText);
    el.dispatchEvent(
      new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        composed: true,
        clipboardData: dt,
      }),
    );
  } catch {
    // Fall through to execCommand / beforeinput tiers.
  }
}

async function applyExecCommandInsert(
  doc: Document,
  el: HTMLElement,
  html: string,
  plainText: string,
): Promise<void> {
  try {
    await clearAndFocusEditor(doc, el);
    if (typeof doc.execCommand === "function") {
      doc.execCommand(html ? "insertHTML" : "insertText", false, html || plainText);
    }
  } catch {
    // Continue to DOM fallback.
  }
  el.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, inputType: "insertFromPaste" }));
}

function applyDirectFallback(el: HTMLElement, html: string, plainText: string, beforeText: string): void {
  try {
    el.focus();
    el.dispatchEvent(
      new InputEvent("beforeinput", {
        bubbles: true,
        cancelable: true,
        composed: true,
        inputType: "insertText",
        data: plainText,
      }),
    );
  } catch {
    // Ignore unsupported InputEvent options.
  }
  if (!contentLanded(el, plainText, beforeText)) {
    if (html) el.innerHTML = html;
    else el.textContent = plainText;
  }
  el.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, inputType: "insertText" }));
}

export async function pasteRichContent(
  doc: Document,
  el: HTMLElement,
  html: string,
  plainText: string,
): Promise<boolean> {
  const beforeText = (el.textContent ?? "").replace(/\s+/gu, " ").trim();
  await clearAndFocusEditor(doc, el);
  dispatchSyntheticPaste(el, html, plainText);
  await sleep(160);
  if (contentLanded(el, plainText, beforeText)) return true;

  await applyExecCommandInsert(doc, el, html, plainText);
  await sleep(140);
  if (contentLanded(el, plainText, beforeText)) return true;

  applyDirectFallback(el, html, plainText, beforeText);
  await sleep(80);
  return contentLanded(el, plainText, beforeText);
}

/** ProseMirror, TipTap, and Lexical editors update internal state & buttons cleanly via execCommand first. */
export async function execRichContent(
  doc: Document,
  el: HTMLElement,
  html: string,
  plainText: string,
): Promise<boolean> {
  const beforeText = (el.textContent ?? "").replace(/\s+/gu, " ").trim();
  await applyExecCommandInsert(doc, el, html, plainText);
  await sleep(220);
  if (contentLanded(el, plainText, beforeText)) return true;
  return pasteRichContent(doc, el, html, plainText);
}

interface Cm6ViewLike {
  state: { doc: { length: number } };
  dispatch: (tr: { changes: { from: number; to: number; insert: string } }) => void;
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

async function tryPasteCodeMirror5Textarea(
  doc: Document,
  el: HTMLElement,
  markdown: string,
): Promise<boolean> {
  if (!(el instanceof HTMLTextAreaElement) || !el.closest(".CodeMirror")) return false;
  el.focus();
  const isMac = doc.defaultView?.navigator?.platform?.includes("Mac") ?? false;
  el.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "a",
      code: "KeyA",
      keyCode: 65,
      which: 65,
      metaKey: isMac,
      ctrlKey: !isMac,
      bubbles: true,
      cancelable: true,
    }),
  );
  dispatchSyntheticPaste(el, "", markdown);
  await sleep(150);
  return true;
}

export async function setMarkdownEditorValue(
  doc: Document,
  el: HTMLElement,
  markdown: string,
): Promise<boolean> {
  const cmInstance = (el as unknown as { CodeMirror?: { setValue: (v: string) => void } }).CodeMirror;
  if (cmInstance && typeof cmInstance.setValue === "function") {
    cmInstance.setValue(markdown);
    return true;
  }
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
}): Promise<HTMLElement | null> {
  const editorEl = await waitForAnySelector<HTMLElement>(options.doc, options.selectors);
  const ok = editorEl ? await setMarkdownEditorValue(options.doc, editorEl, options.markdown) : false;
  recordFillResult(ok, "markdown", options.filled, options.missing);
  return editorEl;
}
