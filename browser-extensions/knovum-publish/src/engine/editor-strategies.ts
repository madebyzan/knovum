import { sleep } from "../drivers/driver-contract";
import {
  type AdapterRunContext,
  type FieldDiagnostic,
  fieldMismatch,
  fieldMissing,
  fieldOk,
} from "./adapter-contract";
import { focusEndExpr, focusSelectAllExpr, setControlledValueExpr } from "./dom-expr";

export interface BeijingTimeParts {
  y: number;
  m: number;
  d: number;
  hh: number;
  mm: number;
  ymd: string;
  hm: string;
  text: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function toBeijingTime(epochMs: number): BeijingTimeParts {
  const dt = new Date(epochMs + 8 * 3_600_000);
  const [y, m, d, hh, mm] = [
    dt.getUTCFullYear(),
    dt.getUTCMonth() + 1,
    dt.getUTCDate(),
    dt.getUTCHours(),
    dt.getUTCMinutes(),
  ];
  const ymd = `${y}-${pad2(m)}-${pad2(d)}`;
  const hm = `${pad2(hh)}:${pad2(mm)}`;
  return { y, m, d, hh, mm, ymd, hm, text: `${ymd} ${hm}` };
}

export const sliceCodePoints = (text: string, maxLength: number): string =>
  [...text].slice(0, maxLength).join("");
const normalizeCheck = (raw: string): string => raw.replace(/\s+/gu, "").trim();

/**
 * Strategy 1: Controlled `<input>` / `<textarea>` (React/Vue).
 */
export async function fillControlledField(
  ctx: AdapterRunContext,
  opts: {
    field: string;
    elemExpr: string;
    value: string;
    maxLength?: number;
    preferSetter?: boolean;
  },
): Promise<FieldDiagnostic> {
  const expected = opts.maxLength ? sliceCodePoints(opts.value.trim(), opts.maxLength) : opts.value.trim();
  if (!expected) return { field: opts.field, status: "skipped" };

  if (!(await ctx.driver.evaluate<boolean>(ctx.tabId, `!!(${opts.elemExpr})`))) {
    return fieldMissing(opts.field, `Element not found for ${opts.field}`);
  }

  if (opts.preferSetter) {
    await ctx.driver.evaluate(ctx.tabId, setControlledValueExpr(opts.elemExpr, expected));
  } else {
    await ctx.driver.evaluate(ctx.tabId, focusSelectAllExpr(opts.elemExpr));
    await ctx.driver.dispatchEditCommand(ctx.tabId, "selectAll");
    await ctx.driver.pressKey(ctx.tabId, "Backspace");
    await ctx.driver.insertText(ctx.tabId, expected);
  }
  await sleep(220);

  let actual =
    (await ctx.driver.evaluate<string>(ctx.tabId, `String((${opts.elemExpr})?.value ?? "")`)) || "";
  if (actual.trim() !== expected) {
    await ctx.driver.evaluate(ctx.tabId, setControlledValueExpr(opts.elemExpr, expected));
    await sleep(200);
    actual = (await ctx.driver.evaluate<string>(ctx.tabId, `String((${opts.elemExpr})?.value ?? "")`)) || "";
  }
  return actual.trim() === expected
    ? fieldOk(opts.field, `${[...actual.trim()].length} chars`)
    : fieldMismatch(opts.field, `${[...expected].length} chars`, `${[...actual.trim()].length} chars`);
}

function verifyProseReadback(
  field: string,
  expected: string,
  actual: string,
  checkNewlines: boolean,
): FieldDiagnostic {
  const normExpected = normalizeCheck(expected);
  const normActual = normalizeCheck(actual);
  if (!normActual.includes(normExpected.slice(0, 12)) || !normActual.includes(normExpected.slice(-12))) {
    return fieldMismatch(field, `${[...expected].length} chars`, `${[...actual.trim()].length} chars`);
  }
  if (checkNewlines) {
    const expectedLines = expected.split("\n").length;
    const actualLines = actual.split("\n").length;
    if (actualLines < Math.floor(expectedLines * 0.8)) {
      return fieldMismatch(field, `${expectedLines} lines`, `${actualLines} lines`, "Newlines collapsed");
    }
  }
  return fieldOk(field, `${[...actual.trim()].length} chars`);
}

/**
 * Strategy 2: ProseMirror / TipTap / Draft.js plain-text or multi-line composer.
 */
export async function fillProseText(
  ctx: AdapterRunContext,
  opts: {
    field: string;
    elemExpr: string;
    text: string;
    clearFirst?: boolean;
    directNewlines?: boolean;
  },
): Promise<FieldDiagnostic> {
  const expected = opts.text.trim();
  if (!expected) return { field: opts.field, status: "skipped" };
  if (!(await ctx.driver.evaluate<boolean>(ctx.tabId, `!!(${opts.elemExpr})`))) {
    return fieldMissing(opts.field, `Editor not found for ${opts.field}`);
  }

  if (opts.clearFirst) {
    await ctx.driver.evaluate(ctx.tabId, focusSelectAllExpr(opts.elemExpr));
    await ctx.driver.dispatchEditCommand(ctx.tabId, "selectAll");
    await ctx.driver.pressKey(ctx.tabId, "Backspace");
    await sleep(120);
  } else {
    await ctx.driver.evaluate(ctx.tabId, focusEndExpr(opts.elemExpr));
  }

  if (opts.directNewlines) await ctx.driver.insertText(ctx.tabId, expected);
  else await ctx.driver.typeLines(ctx.tabId, expected);
  await sleep(300);

  const actual =
    (await ctx.driver.evaluate<string>(
      ctx.tabId,
      `(() => { const e = ${opts.elemExpr}; return e ? (e.value != null ? e.value : (e.innerText || "")) : ""; })()`,
    )) || "";
  return verifyProseReadback(opts.field, expected, actual, Boolean(opts.directNewlines));
}

function verifyRichHtmlReadback(
  field: string,
  plain: string,
  check: { text: string; blocks: number; badAsset: boolean } | null,
): FieldDiagnostic {
  const actualText = check?.text || "";
  const normExpected = normalizeCheck(plain);
  if (normalizeCheck(actualText).length < Math.min(12, normExpected.length)) {
    return fieldMismatch(field, `${[...plain].length} chars`, `${[...actualText].length} chars`);
  }
  if (check?.badAsset) {
    return fieldMismatch(field, "CDN image URLs", "unresolved local image", "Inline image remained local");
  }
  return fieldOk(field, `${[...actualText.trim()].length} chars · ${check?.blocks ?? 0} blocks`);
}

/**
 * Strategy 3: Rich HTML editors (WeChat Official, Zhihu, Reddit) via atomic host OS clipboard + CDP paste.
 */
export async function fillRichHtml(
  ctx: AdapterRunContext,
  opts: { field: string; elemExpr: string; html: string; plainText: string },
): Promise<FieldDiagnostic> {
  const cleanHtml = opts.html.replace(/^<section\b[^>]*>([\s\S]*)<\/section>\s*$/iu, "$1").trim();
  const plain = opts.plainText.trim();
  if (!cleanHtml && !plain) return { field: opts.field, status: "skipped" };

  const focused = await ctx.driver.evaluate<boolean>(
    ctx.tabId,
    `(() => {
      const node = ${opts.elemExpr};
      const target = node?.tagName === "IFRAME" ? node.contentDocument?.body : node;
      if (!target) return false;
      target.focus();
      (target.ownerDocument || document).getSelection()?.selectAllChildren(target);
      return true;
    })()`,
  );
  if (!focused) return fieldMissing(opts.field, `Rich editor not found for ${opts.field}`);

  if (!(await ctx.driver.writeHostClipboard(cleanHtml || null, plain))) {
    return fieldMismatch(
      opts.field,
      "host clipboard staged",
      "clipboard unavailable",
      "Host clipboard bridge failed",
    );
  }
  try {
    await ctx.driver.dispatchEditCommand(ctx.tabId, "selectAll");
    await ctx.driver.pressKey(ctx.tabId, "Backspace");
    await sleep(100);
    await ctx.driver.dispatchEditCommand(ctx.tabId, "paste");
    await sleep(450);
  } finally {
    await ctx.driver.restoreHostClipboard().catch(() => undefined);
  }

  const check = await ctx.driver.evaluate<{ text: string; blocks: number; badAsset: boolean }>(
    ctx.tabId,
    `(() => {
      const node = ${opts.elemExpr};
      const target = node?.tagName === "IFRAME" ? node.contentDocument?.body : node;
      if (!target) return { text: "", blocks: 0, badAsset: false };
      const blocks = target.querySelectorAll("p, h1, h2, h3, section, blockquote, pre, li, div").length;
      return { text: target.innerText || "", blocks, badAsset: /asset:\\/\\/|data:image\\//i.test(target.innerHTML || "") };
    })()`,
  );
  return verifyRichHtmlReadback(opts.field, plain, check);
}

/**
 * Strategy 4: CodeMirror 5 & CodeMirror 6 (Juejin ByteMD, CSDN).
 */
export async function fillCodeMirrorMarkdown(
  ctx: AdapterRunContext,
  opts: { field: string; elemExpr: string; markdown: string },
): Promise<FieldDiagnostic> {
  const md = opts.markdown.trim();
  if (!md) return { field: opts.field, status: "skipped" };

  const directMode = await ctx.driver.evaluate<"cm5" | "cm6" | "dom" | "none">(
    ctx.tabId,
    `(() => {
      const el = ${opts.elemExpr};
      if (!el) return "none";
      const cm5 = el.CodeMirror || el.closest?.(".CodeMirror")?.CodeMirror;
      if (cm5 && typeof cm5.setValue === "function") { cm5.setValue(${JSON.stringify(md)}); return "cm5"; }
      const cm6Host = el.closest?.(".cm-editor") || el;
      const view = el.cmView?.view || cm6Host.cmView?.view || cm6Host.querySelector?.(".cm-content")?.cmView?.view;
      if (view && typeof view.dispatch === "function" && view.state?.doc) {
        view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: ${JSON.stringify(md)} } });
        return "cm6";
      }
      el.focus();
      return "dom";
    })()`,
  );
  if (directMode === "none") return fieldMissing(opts.field, "Markdown editor not found");

  if (directMode === "dom") {
    const staged = await ctx.driver.writeHostClipboard(null, md);
    try {
      await ctx.driver.dispatchEditCommand(ctx.tabId, "selectAll");
      await ctx.driver.pressKey(ctx.tabId, "Backspace");
      await sleep(100);
      if (staged) await ctx.driver.dispatchEditCommand(ctx.tabId, "paste");
      else await ctx.driver.insertText(ctx.tabId, md);
      await sleep(350);
    } finally {
      if (staged) await ctx.driver.restoreHostClipboard().catch(() => undefined);
    }
  }

  const headAnchor = normalizeCheck(md.replace(/^#{1,6}\s+/gmu, "")).slice(0, 10);
  const verified = await ctx.driver.evaluate<{ ok: boolean; chars: number }>(
    ctx.tabId,
    `(() => {
      const el = ${opts.elemExpr};
      if (!el) return { ok: false, chars: 0 };
      const cm5 = el.CodeMirror || el.closest?.(".CodeMirror")?.CodeMirror;
      if (cm5 && typeof cm5.getValue === "function") {
        const v = cm5.getValue() || "";
        return { ok: v.length >= ${Math.floor(md.length * 0.8)}, chars: v.length };
      }
      const host = el.closest?.(".cm-editor") || el;
      const view = el.cmView?.view || host.cmView?.view || host.querySelector?.(".cm-content")?.cmView?.view;
      if (view?.state?.doc) {
        return { ok: view.state.doc.length >= ${Math.floor(md.length * 0.8)}, chars: view.state.doc.length };
      }
      const visible = (host.innerText || el.innerText || "").replace(/\\s+/gu, "");
      return { ok: visible.includes(${JSON.stringify(headAnchor)}) || visible.length > 0, chars: visible.length };
    })()`,
  );
  return verified?.ok
    ? fieldOk(opts.field, `${verified.chars} chars (${directMode})`)
    : fieldMismatch(opts.field, `${md.length} chars`, `${verified?.chars ?? 0} chars`);
}
