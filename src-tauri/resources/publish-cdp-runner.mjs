import fs from "node:fs";
import readline from "node:readline";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
// browser-extensions/knovum-publish/src/drivers/driver-contract.ts
function sleep(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}
function runSequential(items, fn) {
	return items.reduce((chain, item, index) => chain.then(() => fn(item, index)), Promise.resolve());
}
async function pollUntil(fn, opts) {
	const deadline = Date.now() + opts.timeoutMs;
	const tick = async () => {
		const value = await fn();
		if (value !== null && value !== void 0) return value;
		if (Date.now() >= deadline) return null;
		await sleep(opts.intervalMs);
		return tick();
	};
	return tick();
}
async function repeatUntil(maxAttempts, fn) {
	const step = async (attempt) => {
		if (attempt >= maxAttempts) return false;
		if (await fn(attempt)) return true;
		return step(attempt + 1);
	};
	return step(0);
}
// browser-extensions/knovum-publish/src/engine/adapter-contract.ts
function fieldOk(field, actualSummary, expectedSummary) {
	return {
		field,
		status: "verified",
		...expectedSummary ? { expectedSummary } : {},
		...actualSummary ? { actualSummary } : {}
	};
}
function fieldMissing(field, message) {
	return {
		field,
		status: "missing",
		message
	};
}
function fieldMismatch(field, expectedSummary, actualSummary, message) {
	return {
		field,
		status: "mismatch",
		expectedSummary,
		actualSummary,
		...message ? { message } : {}
	};
}
// browser-extensions/knovum-publish/src/engine/dom-expr.ts
/**
* Pure JavaScript expression builders executed inside CDP `Runtime.evaluate`.
* Keeps 100% of control flow outside the target page and transparently pierces open Shadow DOMs.
*/
var DEEP_QUERY_ALL_IIFE = `(function __kDeepAll(sel, root) {
  const out = [];
  const queue = [root || document];
  while (queue.length > 0) {
    const cur = queue.shift();
    try {
      const list = cur.querySelectorAll(sel);
      for (let i = 0; i < list.length; i += 1) out.push(list[i]);
    } catch {}
    const all = cur.querySelectorAll("*");
    for (let i = 0; i < all.length; i += 1) {
      const el = all[i];
      if (el.tagName.includes("-") && el.shadowRoot) queue.push(el.shadowRoot);
    }
  }
  return out;
})`;
function q(selector) {
	return `document.querySelector(${JSON.stringify(selector)})`;
}
function qAny(selectors) {
	return `((sels) => {
    for (const s of sels) {
      const el = document.querySelector(s);
      if (el) return el;
    }
    return null;
  })(${JSON.stringify(selectors)})`;
}
function deepQ(selector, rootExpr = "document") {
	return `(${DEEP_QUERY_ALL_IIFE}(${JSON.stringify(selector)}, ${rootExpr})[0] || null)`;
}
function deepQAll(selector, rootExpr = "document") {
	return `${DEEP_QUERY_ALL_IIFE}(${JSON.stringify(selector)}, ${rootExpr})`;
}
function deepQAny(selectors, rootExpr = "document") {
	return `((sels, root) => {
    const fn = ${DEEP_QUERY_ALL_IIFE};
    for (const s of sels) {
      const hit = fn(s, root)[0];
      if (hit) return hit;
    }
    return null;
  })(${JSON.stringify(selectors)}, ${rootExpr})`;
}
function byText(text, rootExpr = "document.body", pickFirst = false) {
	const picker = pickFirst ? "[0]" : ".at(-1)";
	return `(() => {
    const root = ${rootExpr};
    if (!root) return null;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let n;
    const hits = [];
    while ((n = w.nextNode())) {
      if ((n.nodeValue || "").trim() === ${JSON.stringify(text)}) hits.push(n.parentElement);
    }
    return hits.filter((e) => e && e.getClientRects().length > 0)${picker} || null;
  })()`;
}
function anyText(texts, maxX = 1e6, rootExpr = "document.body") {
	return `(() => {
    const root = ${rootExpr};
    if (!root) return null;
    const want = ${JSON.stringify(texts)};
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let n;
    const hits = [];
    while ((n = w.nextNode())) {
      if (want.includes((n.nodeValue || "").trim())) {
        const el = n.parentElement;
        const r = el && el.getBoundingClientRect();
        if (r && r.width > 0 && r.x < ${maxX}) hits.push(el);
      }
    }
    return hits.at(-1) || null;
  })()`;
}
function focusEndExpr(elemExpr) {
	return `(() => {
    const el = ${elemExpr};
    if (!el) return false;
    el.focus();
    const sel = (el.ownerDocument || document).getSelection();
    if (sel) {
      sel.selectAllChildren(el);
      sel.collapseToEnd();
    }
    return true;
  })()`;
}
function focusSelectAllExpr(elemExpr) {
	return `(() => {
    const el = ${elemExpr};
    if (!el) return false;
    el.focus();
    if (typeof el.select === "function") {
      el.select();
    } else {
      const sel = (el.ownerDocument || document).getSelection();
      if (sel) sel.selectAllChildren(el);
    }
    return true;
  })()`;
}
function setControlledValueExpr(elemExpr, value) {
	return `(() => {
    const el = ${elemExpr};
    if (!el) return null;
    el.focus();
    const prev = el.value;
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    if (setter) setter.call(el, ${JSON.stringify(value)});
    else el.value = ${JSON.stringify(value)};
    if (el._valueTracker) el._valueTracker.setValue(prev === ${JSON.stringify(value)} ? "" : prev);
    el.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    el.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
    return el.value;
  })()`;
}
function highlightButtonExpr(elemExpr) {
	return `(() => {
    const el = ${elemExpr};
    if (!el) return false;
    if (typeof el.scrollIntoView === "function") el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.style.outline = "2px solid #2563EB";
    el.style.outlineOffset = "3px";
    return true;
  })()`;
}
// browser-extensions/knovum-publish/src/engine/editor-strategies.ts
function pad2$1(n) {
	return String(n).padStart(2, "0");
}
function toBeijingTime(epochMs) {
	const dt = new Date(epochMs + 288e5);
	const [y, m, d, hh, mm] = [
		dt.getUTCFullYear(),
		dt.getUTCMonth() + 1,
		dt.getUTCDate(),
		dt.getUTCHours(),
		dt.getUTCMinutes()
	];
	const ymd = `${y}-${pad2$1(m)}-${pad2$1(d)}`;
	const hm = `${pad2$1(hh)}:${pad2$1(mm)}`;
	return {
		y,
		m,
		d,
		hh,
		mm,
		ymd,
		hm,
		text: `${ymd} ${hm}`
	};
}
var sliceCodePoints = (text, maxLength) => [...text].slice(0, maxLength).join("");
var normalizeCheck = (raw) => raw.replace(/\s+/gu, "").trim();
/**
* Strategy 1: Controlled `<input>` / `<textarea>` (React/Vue).
*/
async function fillControlledField(ctx, opts) {
	const expected = opts.maxLength ? sliceCodePoints(opts.value.trim(), opts.maxLength) : opts.value.trim();
	if (!expected) return {
		field: opts.field,
		status: "skipped"
	};
	if (!await ctx.driver.evaluate(ctx.tabId, `!!(${opts.elemExpr})`)) return fieldMissing(opts.field, `Element not found for ${opts.field}`);
	if (opts.preferSetter) await ctx.driver.evaluate(ctx.tabId, setControlledValueExpr(opts.elemExpr, expected));
	else {
		await ctx.driver.evaluate(ctx.tabId, focusSelectAllExpr(opts.elemExpr));
		await ctx.driver.dispatchEditCommand(ctx.tabId, "selectAll");
		await ctx.driver.pressKey(ctx.tabId, "Backspace");
		await ctx.driver.insertText(ctx.tabId, expected);
	}
	await sleep(220);
	let actual = await ctx.driver.evaluate(ctx.tabId, `String((${opts.elemExpr})?.value ?? "")`) || "";
	if (actual.trim() !== expected) {
		await ctx.driver.evaluate(ctx.tabId, setControlledValueExpr(opts.elemExpr, expected));
		await sleep(200);
		actual = await ctx.driver.evaluate(ctx.tabId, `String((${opts.elemExpr})?.value ?? "")`) || "";
	}
	return actual.trim() === expected ? fieldOk(opts.field, `${[...actual.trim()].length} chars`) : fieldMismatch(opts.field, `${[...expected].length} chars`, `${[...actual.trim()].length} chars`);
}
function verifyProseReadback(field, expected, actual, checkNewlines) {
	const normExpected = normalizeCheck(expected);
	const normActual = normalizeCheck(actual);
	if (!normActual.includes(normExpected.slice(0, 12)) || !normActual.includes(normExpected.slice(-12))) return fieldMismatch(field, `${[...expected].length} chars`, `${[...actual.trim()].length} chars`);
	if (checkNewlines) {
		const expectedLines = expected.split("\n").length;
		const actualLines = actual.split("\n").length;
		if (actualLines < Math.floor(expectedLines * .8)) return fieldMismatch(field, `${expectedLines} lines`, `${actualLines} lines`, "Newlines collapsed");
	}
	return fieldOk(field, `${[...actual.trim()].length} chars`);
}
/**
* Strategy 2: ProseMirror / TipTap / Draft.js plain-text or multi-line composer.
*/
async function fillProseText(ctx, opts) {
	const expected = opts.text.trim();
	if (!expected) return {
		field: opts.field,
		status: "skipped"
	};
	if (!await ctx.driver.evaluate(ctx.tabId, `!!(${opts.elemExpr})`)) return fieldMissing(opts.field, `Editor not found for ${opts.field}`);
	if (opts.clearFirst) {
		await ctx.driver.evaluate(ctx.tabId, focusSelectAllExpr(opts.elemExpr));
		await ctx.driver.dispatchEditCommand(ctx.tabId, "selectAll");
		await ctx.driver.pressKey(ctx.tabId, "Backspace");
		await sleep(120);
	} else await ctx.driver.evaluate(ctx.tabId, focusEndExpr(opts.elemExpr));
	if (opts.directNewlines) await ctx.driver.insertText(ctx.tabId, expected);
	else await ctx.driver.typeLines(ctx.tabId, expected);
	await sleep(300);
	const actual = await ctx.driver.evaluate(ctx.tabId, `(() => { const e = ${opts.elemExpr}; return e ? (e.value != null ? e.value : (e.innerText || "")) : ""; })()`) || "";
	return verifyProseReadback(opts.field, expected, actual, Boolean(opts.directNewlines));
}
function verifyRichHtmlReadback(field, plain, check) {
	const actualText = check?.text || "";
	const normExpected = normalizeCheck(plain);
	if (normalizeCheck(actualText).length < Math.min(12, normExpected.length)) return fieldMismatch(field, `${[...plain].length} chars`, `${[...actualText].length} chars`);
	if (check?.badAsset) return fieldMismatch(field, "CDN image URLs", "unresolved local image", "Inline image remained local");
	return fieldOk(field, `${[...actualText.trim()].length} chars · ${check?.blocks ?? 0} blocks`);
}
/**
* Strategy 3: Rich HTML editors (WeChat Official, Zhihu, Reddit) via atomic host OS clipboard + CDP paste.
*/
async function fillRichHtml(ctx, opts) {
	const cleanHtml = opts.html.replace(/^<section\b[^>]*>([\s\S]*)<\/section>\s*$/iu, "$1").trim();
	const plain = opts.plainText.trim();
	if (!cleanHtml && !plain) return {
		field: opts.field,
		status: "skipped"
	};
	if (!await ctx.driver.evaluate(ctx.tabId, `(() => {
      const node = ${opts.elemExpr};
      const target = node?.tagName === "IFRAME" ? node.contentDocument?.body : node;
      if (!target) return false;
      target.focus();
      (target.ownerDocument || document).getSelection()?.selectAllChildren(target);
      return true;
    })()`)) return fieldMissing(opts.field, `Rich editor not found for ${opts.field}`);
	if (!await ctx.driver.writeHostClipboard(cleanHtml || null, plain)) return fieldMismatch(opts.field, "host clipboard staged", "clipboard unavailable", "Host clipboard bridge failed");
	try {
		await ctx.driver.dispatchEditCommand(ctx.tabId, "selectAll");
		await ctx.driver.pressKey(ctx.tabId, "Backspace");
		await sleep(100);
		await ctx.driver.dispatchEditCommand(ctx.tabId, "paste");
		await sleep(450);
	} finally {
		await ctx.driver.restoreHostClipboard().catch(() => void 0);
	}
	const check = await ctx.driver.evaluate(ctx.tabId, `(() => {
      const node = ${opts.elemExpr};
      const target = node?.tagName === "IFRAME" ? node.contentDocument?.body : node;
      if (!target) return { text: "", blocks: 0, badAsset: false };
      const blocks = target.querySelectorAll("p, h1, h2, h3, section, blockquote, pre, li, div").length;
      return { text: target.innerText || "", blocks, badAsset: /asset:\\/\\/|data:image\\//i.test(target.innerHTML || "") };
    })()`);
	return verifyRichHtmlReadback(opts.field, plain, check);
}
/**
* Strategy 4: CodeMirror 5 & CodeMirror 6 (Juejin ByteMD, CSDN).
*/
async function fillCodeMirrorMarkdown(ctx, opts) {
	const md = opts.markdown.trim();
	if (!md) return {
		field: opts.field,
		status: "skipped"
	};
	const directMode = await ctx.driver.evaluate(ctx.tabId, `(() => {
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
    })()`);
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
			if (staged) await ctx.driver.restoreHostClipboard().catch(() => void 0);
		}
	}
	const headAnchor = normalizeCheck(md.replace(/^#{1,6}\s+/gmu, "")).slice(0, 10);
	const verified = await ctx.driver.evaluate(ctx.tabId, `(() => {
      const el = ${opts.elemExpr};
      if (!el) return { ok: false, chars: 0 };
      const cm5 = el.CodeMirror || el.closest?.(".CodeMirror")?.CodeMirror;
      if (cm5 && typeof cm5.getValue === "function") {
        const v = cm5.getValue() || "";
        return { ok: v.length >= ${Math.floor(md.length * .8)}, chars: v.length };
      }
      const host = el.closest?.(".cm-editor") || el;
      const view = el.cmView?.view || host.cmView?.view || host.querySelector?.(".cm-content")?.cmView?.view;
      if (view?.state?.doc) {
        return { ok: view.state.doc.length >= ${Math.floor(md.length * .8)}, chars: view.state.doc.length };
      }
      const visible = (host.innerText || el.innerText || "").replace(/\\s+/gu, "");
      return { ok: visible.includes(${JSON.stringify(headAnchor)}) || visible.length > 0, chars: visible.length };
    })()`);
	return verified?.ok ? fieldOk(opts.field, `${verified.chars} chars (${directMode})`) : fieldMismatch(opts.field, `${md.length} chars`, `${verified?.chars ?? 0} chars`);
}
// browser-extensions/knovum-publish/src/adapters/platforms/bilibili.ts
var TITLE$5 = q("input[placeholder=\"请输入稿件标题\"]");
var TAG_INPUT$1 = q("input[placeholder=\"按回车键Enter创建标签\"]");
var TAGS_EXPR = `[...document.querySelectorAll('.tag-pre-wrp .label-item-v2-content')].map((e) => e.innerText.trim())`;
var COVER_SET = `(() => { const e = document.querySelector('.cover-module-main .cover-empty'); return !e || !e.offsetParent; })()`;
var IMG_INPUT$1 = `[...document.querySelectorAll('input[type=file]')].find((i) => /image\\/png/.test(i.accept)) || null`;
async function applyCover(ctx, coverPath) {
	return ctx.driver.withFocus(ctx.tabId, async () => {
		return await repeatUntil(2, async () => {
			await ctx.driver.evaluate(ctx.tabId, `(() => {
          const open = [...document.querySelectorAll('*')].some((e) => e.childElementCount === 0 && e.textContent.trim() === '封面制作' && e.getClientRects().length);
          if (!open) document.querySelector('.cover-module-main .cover-empty, .cover-module-main .cover-slot')?.click();
          return true;
        })()`);
			if (!await ctx.driver.waitFor(ctx.tabId, `!!(${IMG_INPUT$1})`, { timeoutMs: 15e3 })) return false;
			await sleep(900);
			await ctx.driver.evaluate(ctx.tabId, `(() => {
          const c = document.querySelector('.operation .sync');
          if (c && c.querySelector('input')?.value !== 'true') c.querySelector('label.sync-checkbox')?.click();
          return true;
        })()`);
			await sleep(400);
			await ctx.driver.setFiles(ctx.tabId, IMG_INPUT$1, [coverPath]);
			await sleep(4e3);
			await ctx.driver.click(ctx.tabId, byText("完成"));
			await sleep(2e3);
			return ctx.driver.evaluate(ctx.tabId, COVER_SET);
		}) ? fieldOk("cover", "4:3 + 16:9 synced") : fieldMismatch("cover", "4:3 cover", "not set");
	});
}
async function applySchedule$6(ctx, epochMs) {
	const s = toBeijingTime(epochMs);
	const tc = ".time-container";
	await ctx.driver.evaluate(ctx.tabId, `(() => { const w = document.querySelector('${tc} .switch-container'); if (w && !w.classList.contains('switch-container-active')) w.click(); return true; })()`);
	if (!await ctx.driver.waitFor(ctx.tabId, `!!document.querySelector('${tc} .date-picker-date')`, { timeoutMs: 5e3 })) return fieldMissing("schedule", "Bilibili schedule switch did not open");
	await ctx.driver.fireMouseSeq(ctx.tabId, `document.querySelector('${tc} .date-picker-date')`);
	await sleep(450);
	const wantMonth = `${s.y}年${s.m}月`;
	await repeatUntil(3, async () => {
		if (await ctx.driver.evaluate(ctx.tabId, `(document.querySelector('${tc} .date-picker-nav-title')?.textContent || '').trim()`) === wantMonth) return true;
		await ctx.driver.fireMouseSeq(ctx.tabId, `document.querySelector('${tc} .next-btn-day')`);
		await sleep(350);
		return false;
	});
	await ctx.driver.fireMouseSeq(ctx.tabId, `[...document.querySelectorAll('${tc} .date-wrp .date-item, ${tc} .date-wrp .date-item-selected')].find((e) => e.textContent.trim() === '${s.d}') || null`);
	await sleep(450);
	await ctx.driver.fireMouseSeq(ctx.tabId, `document.querySelector('${tc} .date-picker-timer')`);
	await sleep(450);
	const col = (idx, val) => `[...(document.querySelectorAll('${tc} .time-picker-panel-select-wrp')[${idx}]?.children || [])].find((e) => e.textContent.trim() === '${String(val).padStart(2, "0")}') || null`;
	await ctx.driver.fireMouseSeq(ctx.tabId, col(0, s.hh));
	await sleep(350);
	await ctx.driver.fireMouseSeq(ctx.tabId, col(1, s.mm));
	await sleep(350);
	await ctx.driver.fireMouseSeq(ctx.tabId, `document.querySelector('${tc} .date-picker-timer')`);
	await sleep(350);
	const got = await ctx.driver.evaluate(ctx.tabId, `[...document.querySelectorAll('${tc} .date-show')].map((e) => e.textContent.trim()).join(' ')`);
	return got === s.text ? fieldOk("schedule", got) : fieldMismatch("schedule", s.text, got || "unset");
}
async function fillDescription(ctx, plainText) {
	const descText = plainText.trim().slice(0, 2e3);
	if (!descText) return null;
	const len = await ctx.driver.evaluate(ctx.tabId, `(() => {
      const ed = [...document.querySelectorAll('.ql-editor')].find((e) => (e.dataset.placeholder || '').startsWith('填写更全面')) || document.querySelector('.ql-editor');
      const q = ed && ed.closest('.ql-container')?.__quill;
      if (!q) return null;
      q.setText(${JSON.stringify(descText)});
      return (ed.innerText || '').trim().length;
    })()`);
	return len != null && len > 0 ? fieldOk("body", `${len} chars`) : fieldMissing("body", "Quill description editor not found");
}
async function fillTags(ctx, rawTags) {
	const tags = rawTags.slice(0, 10).map((t) => t.replace(/^#+/u, "").trim().slice(0, 20)).filter(Boolean);
	if (tags.length === 0) return null;
	await repeatUntil(12, async () => {
		if (!await ctx.driver.evaluate(ctx.tabId, `(() => { const c = document.querySelector('.tag-pre-wrp .label-item-v2-container svg.close'); if (!c) return 0; c.dispatchEvent(new MouseEvent('click', { bubbles: true })); return 1; })()`)) return true;
		await sleep(250);
		return false;
	});
	await runSequential(tags, async (tag) => {
		const before = (await ctx.driver.evaluate(ctx.tabId, TAGS_EXPR)).length;
		await ctx.driver.evaluate(ctx.tabId, `(${TAG_INPUT$1})?.focus()`);
		await ctx.driver.insertText(ctx.tabId, tag);
		await sleep(400);
		await ctx.driver.pressKey(ctx.tabId, "Enter");
		await sleep(750);
		if ((await ctx.driver.evaluate(ctx.tabId, TAGS_EXPR)).length <= before) await ctx.driver.evaluate(ctx.tabId, `(() => { const i = ${TAG_INPUT$1}; if (i) { i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); } })()`);
	});
	return fieldOk("tags", `${(await ctx.driver.evaluate(ctx.tabId, TAGS_EXPR)).length}/${tags.length} tags`);
}
var bilibiliAdapter = {
	id: "bilibili",
	displayName: "Bilibili",
	composeUrl: () => "https://member.bilibili.com/platform/upload/video/frame",
	loginCheck: { urlPatterns: [/passport\.bilibili\.com/iu, /login/iu] },
	readyExpr: () => `!!document.querySelector('.bcc-upload-wrapper input[type=file]')`,
	async uploadInitialMedia(ctx) {
		const video = ctx.job.assets.find((a) => a.mimeType.startsWith("video/"));
		if (!video?.localPath) return [fieldMissing("video", "Bilibili requires a local video file")];
		await ctx.driver.setFiles(ctx.tabId, `document.querySelector('.bcc-upload-wrapper input[type=file]')`, [video.localPath]);
		if (!await ctx.driver.waitFor(ctx.tabId, `!!(${TITLE$5})`, { timeoutMs: 3e4 })) return [fieldMissing("video", "Video form did not appear after upload")];
		await sleep(1200);
		return [fieldOk("video", video.fileName)];
	},
	async fillFields(ctx) {
		const results = [];
		const { payload } = ctx.job;
		const cover = ctx.job.assets.find((a) => a.mimeType.startsWith("image/"));
		if (cover?.localPath) results.push(await applyCover(ctx, cover.localPath));
		results.push(await fillControlledField(ctx, {
			field: "title",
			elemExpr: TITLE$5,
			value: payload.title,
			maxLength: 80,
			preferSetter: true
		}));
		const desc = await fillDescription(ctx, payload.plainText);
		if (desc) results.push(desc);
		const tagDiag = await fillTags(ctx, payload.tags);
		if (tagDiag) results.push(tagDiag);
		if (payload.scheduledAt) results.push(await applySchedule$6(ctx, payload.scheduledAt));
		return results;
	},
	uploadDoneExpr: `document.body.innerText.includes('上传完成')`,
	publishButtonExpr: `document.querySelector('.submit-add') || ${byText("立即投稿")}`
};
// browser-extensions/knovum-publish/src/engine/markdown-image-upload.ts
var MD_IMAGE_RE = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/gu;
var LOCAL_SRC_RE$1 = /^(?:asset:|https?:\/\/asset\.localhost|file:|knovum-node:)/iu;
var CDN_URL_RE = /!\[[^\]]*\]\((https?:\/\/[^\s)]+)\)/u;
function matchAssetForUrl(url, images) {
	if (!LOCAL_SRC_RE$1.test(url)) return void 0;
	let decoded = url;
	try {
		decoded = decodeURIComponent(url);
	} catch {}
	const norm = decoded.replace(/\\/gu, "/");
	return images.find((asset) => {
		const localNorm = asset.localPath.replace(/\\/gu, "/");
		return norm === localNorm || norm.endsWith(`/${asset.fileName}`) || norm.endsWith(asset.fileName);
	});
}
function buildDispatchFileExpr(editorExpr, eventType, asset, base64) {
	const clearAndDispatch = eventType === "paste" ? `const target = el.querySelector?.("textarea") || el;
         target.focus?.();
         const dt = new DataTransfer();
         dt.items.add(file);
         const ev = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true });
         target.dispatchEvent(ev);` : `const dt = new DataTransfer();
         dt.items.add(file);
         const ev = new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true });
         el.dispatchEvent(ev);`;
	return `(() => {
    const el = ${editorExpr};
    if (!el) return false;
    const cm5 = el.CodeMirror || el.closest?.(".CodeMirror")?.CodeMirror;
    if (cm5 && typeof cm5.setValue === "function") cm5.setValue("");
    else if (el.isContentEditable) el.textContent = "";
    const bin = atob(${JSON.stringify(base64)});
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    const file = new File([bytes], ${JSON.stringify(asset.fileName)}, { type: ${JSON.stringify(asset.mimeType)} });
    ${clearAndDispatch}
    return true;
  })()`;
}
function readEditorTextExpr(editorExpr) {
	return `(() => {
    const el = ${editorExpr};
    if (!el) return "";
    const cm5 = el.CodeMirror || el.closest?.(".CodeMirror")?.CodeMirror;
    if (cm5 && typeof cm5.getValue === "function") return String(cm5.getValue() || "");
    const host = el.closest?.(".cm-editor") || el;
    const view = el.cmView?.view || host.cmView?.view || host.querySelector?.(".cm-content")?.cmView?.view;
    if (view?.state?.doc) return String(view.state.doc.toString() || "");
    return String(el.innerText || el.textContent || "");
  })()`;
}
async function waitUploadedCdnUrl(ctx, editorExpr, timeoutMs) {
	return pollUntil(async () => {
		const text = await ctx.driver.evaluate(ctx.tabId, readEditorTextExpr(editorExpr), { userGesture: false }).catch(() => "");
		return (CDN_URL_RE.exec(text) ?? /(https?:\/\/[^\s)"'<>]+)/u.exec(text))?.[1] ?? null;
	}, {
		timeoutMs,
		intervalMs: 450
	});
}
async function uploadSingleMarkdownImage(ctx, editorExpr, asset) {
	const b64 = await ctx.readAssetBase64(asset);
	if (!b64) return null;
	await ctx.driver.evaluate(ctx.tabId, buildDispatchFileExpr(editorExpr, "paste", asset, b64));
	const fromPaste = await waitUploadedCdnUrl(ctx, editorExpr, 1e4);
	if (fromPaste) return fromPaste;
	await ctx.driver.evaluate(ctx.tabId, buildDispatchFileExpr(editorExpr, "drop", asset, b64));
	const fromDrop = await waitUploadedCdnUrl(ctx, editorExpr, 1e4);
	if (fromDrop) return fromDrop;
	await sleep(200);
	return null;
}
/**
* Uploads local `asset://` Markdown images through the editor's native paste/drop CDN uploader
* (Juejin ByteMD, CSDN) and rewrites every Markdown image link to a real `https://` CDN URL.
* Never leaves broken `asset://localhost/...` URLs inside the editor.
*/
async function resolveMarkdownImagesToCdn(ctx, editorExpr, bodyMarkdown) {
	const images = ctx.job.assets.filter((a) => a.mimeType.startsWith("image/"));
	if (!bodyMarkdown.includes("![")) return {
		markdown: bodyMarkdown,
		uploaded: 0,
		unresolved: 0
	};
	const needed = /* @__PURE__ */ new Map();
	let hasLocalRef = false;
	for (const match of bodyMarkdown.matchAll(MD_IMAGE_RE)) {
		const url = match[2] ?? "";
		if (!LOCAL_SRC_RE$1.test(url)) continue;
		hasLocalRef = true;
		const asset = matchAssetForUrl(url, images);
		if (asset) needed.set(asset.assetId, asset);
	}
	if (!hasLocalRef) return {
		markdown: bodyMarkdown,
		uploaded: 0,
		unresolved: 0
	};
	const uploadedUrls = /* @__PURE__ */ new Map();
	if (needed.size > 0) {
		await ctx.report({
			status: "uploading_assets",
			stepMessage: `Uploading ${needed.size} Markdown image(s) to platform CDN…`
		});
		await runSequential([...needed.values()], async (asset) => {
			const cdn = await uploadSingleMarkdownImage(ctx, editorExpr, asset);
			if (cdn) uploadedUrls.set(asset.assetId, cdn);
		});
	}
	let unresolved = 0;
	return {
		markdown: bodyMarkdown.replace(MD_IMAGE_RE, (full, alt, url) => {
			if (!LOCAL_SRC_RE$1.test(url)) return full;
			const asset = matchAssetForUrl(url, images);
			const cdn = asset ? uploadedUrls.get(asset.assetId) : void 0;
			if (cdn) return `![${alt}](${cdn})`;
			unresolved += 1;
			const cleanAlt = alt.trim();
			return cleanAlt ? `> [配图待手动上传：${cleanAlt}]` : "";
		}),
		uploaded: uploadedUrls.size,
		unresolved
	};
}
// browser-extensions/knovum-publish/src/adapters/platforms/csdn.ts
var TITLE_DISPLAY = qAny([".article-bar__title-display", ".article-bar__input-box"]);
var TITLE_INPUT$1 = qAny([
	".article-bar__title--input",
	".article-bar__title input",
	"input[placeholder*=\"文章标题\"]"
]);
var EDITOR$5 = qAny([
	"pre.editor__inner[contenteditable='true']",
	".editor__inner[contenteditable='true']",
	".CodeMirror",
	"pre.editor__inner"
]);
var csdnAdapter = {
	id: "csdn",
	displayName: "CSDN",
	composeUrl: () => "https://editor.csdn.net/md/",
	loginCheck: {
		urlPatterns: [/passport\.csdn\.net/iu],
		domExpr: `!!document.querySelector('.login-box, .main-login')`
	},
	readyExpr: () => `!!(${EDITOR$5})`,
	async fillFields(ctx) {
		const results = [];
		const { payload } = ctx.job;
		if (await ctx.driver.evaluate(ctx.tabId, `!!(${TITLE_DISPLAY})`)) {
			await ctx.driver.click(ctx.tabId, TITLE_DISPLAY);
			await sleep(180);
		}
		results.push(await fillControlledField(ctx, {
			field: "title",
			elemExpr: TITLE_INPUT$1,
			value: payload.title,
			maxLength: 100
		}));
		const cdn = await resolveMarkdownImagesToCdn(ctx, EDITOR$5, payload.bodyMarkdown);
		if (cdn.uploaded > 0 || cdn.unresolved > 0) results.push(cdn.unresolved === 0 ? fieldOk("images", `${cdn.uploaded} CDN image(s)`) : fieldMismatch("images", `${cdn.uploaded + cdn.unresolved} CDN images`, `${cdn.uploaded} uploaded`, "Some local images could not be uploaded to CSDN CDN"));
		results.push(await fillCodeMirrorMarkdown(ctx, {
			field: "body",
			elemExpr: EDITOR$5,
			markdown: cdn.markdown
		}));
		return results;
	},
	publishButtonExpr: qAny(["button.btn-publish", ".article-bar__user-box button"])
};
// browser-extensions/knovum-publish/src/engine/topic-helpers.ts
async function pickSingleTopic(ctx, tag, itemsExpr, realClick) {
	const hashTag = `#${tag}`;
	await ctx.driver.insertText(ctx.tabId, hashTag);
	const findExpr = `(${itemsExpr}).filter((e) => e.getClientRects().length > 0).find((e) => (e.innerText || "").split("\\n")[0].trim() === ${JSON.stringify(hashTag)}) || null`;
	const picked = await repeatUntil(8, async () => {
		await sleep(450);
		const state = await ctx.driver.evaluate(ctx.tabId, `(() => {
        const items = (${itemsExpr}).filter((e) => e.getClientRects().length > 0);
        const hit = items.find((e) => (e.innerText || "").split("\\n")[0].trim() === ${JSON.stringify(hashTag)});
        if (hit) { ${realClick ? "return \"found\";" : "hit.click(); return \"picked\";"} }
        return items.length > 0 ? "nomatch" : "none";
      })()`);
		if (state === "picked") return true;
		if (state === "found") return ctx.driver.click(ctx.tabId, findExpr);
		return false;
	});
	if (!picked) await ctx.driver.insertText(ctx.tabId, " ");
	await sleep(350);
	return picked;
}
/**
* Shared `#topic` autocomplete selector (Xiaohongshu, Douyin).
* Only picks exact first-line matches; unmatched topics stay plain text and are reported cleanly.
*/
async function pickTopicsAutocomplete(ctx, opts) {
	const picked = [];
	const plain = [];
	await runSequential(opts.topics.map((raw) => raw.replace(/^#+/u, "").trim()).filter(Boolean).slice(0, opts.maxTopics ?? 10), async (tag) => {
		(await pickSingleTopic(ctx, tag, opts.itemsExpr, Boolean(opts.realClick)) ? picked : plain).push(tag);
	});
	return {
		picked,
		plain
	};
}
// browser-extensions/knovum-publish/src/adapters/platforms/douyin.ts
var TITLE$4 = q("input[placeholder=\"填写作品标题，为作品获得更多流量\"]");
var EDITOR$4 = q(".editor-kit-container[contenteditable=true]");
var COVER_INPUT = `[...document.querySelectorAll('input.semi-upload-hidden-input')].find((i) => {
  let p = i;
  for (let k = 0; k < 4 && p; k += 1) p = p.parentElement;
  return Boolean(p && p.innerText && p.innerText.includes('上传封面'));
}) || null`;
async function applySchedule$5(ctx, epochMs) {
	const s = toBeijingTime(epochMs);
	const input = `document.querySelector('[class*=schedule-part] input.semi-input')`;
	if (!await ctx.driver.evaluate(ctx.tabId, `(() => {
      const l = [...document.querySelectorAll('[class*=schedule-part] label')].find((x) => x.textContent.includes('定时发布'));
      if (!l) return false;
      l.click();
      return true;
    })()`) || !await ctx.driver.waitFor(ctx.tabId, `!!(${input})`, { timeoutMs: 5e3 })) return fieldMissing("schedule", "Douyin schedule option not found");
	await ctx.driver.evaluate(ctx.tabId, `(() => { const i = ${input}; i.focus(); i.select(); return true; })()`);
	await ctx.driver.insertText(ctx.tabId, s.text);
	await sleep(450);
	await ctx.driver.pressKey(ctx.tabId, "Enter");
	await sleep(350);
	await ctx.driver.pressKey(ctx.tabId, "Escape");
	await sleep(350);
	await ctx.driver.evaluate(ctx.tabId, `(${input}).blur()`);
	await sleep(350);
	const got = await ctx.driver.evaluate(ctx.tabId, `(${input}).value || ''`);
	return got === s.text ? fieldOk("schedule", got) : fieldMismatch("schedule", s.text, got || "unset");
}
function pickCoverPaths(ctx) {
	const covers = ctx.job.assets.filter((a) => a.mimeType.startsWith("image/") && a.localPath);
	const horiz = covers.find((a) => (a.width ?? 0) > (a.height ?? 0)) ?? covers[0];
	const vert = covers.find((a) => (a.height ?? 0) > (a.width ?? 0));
	return {
		horizPath: horiz?.localPath ?? null,
		vertPath: vert?.localPath ?? null
	};
}
async function applyCovers(ctx) {
	const { horizPath, vertPath } = pickCoverPaths(ctx);
	if (!horizPath && !vertPath) return null;
	if (!await ctx.driver.click(ctx.tabId, byText("选择封面", "document.body", true))) return null;
	if (!await ctx.driver.waitFor(ctx.tabId, `!!(${COVER_INPUT})`, { timeoutMs: 15e3 })) return fieldMissing("cover", "Cover dialog did not open");
	await sleep(1200);
	if (horizPath) {
		await ctx.driver.setFiles(ctx.tabId, COVER_INPUT, [horizPath]);
		await sleep(2500);
	}
	if (vertPath) {
		await ctx.driver.click(ctx.tabId, byText("设置竖封面", "document.body", true));
		await sleep(1800);
		await ctx.driver.setFiles(ctx.tabId, COVER_INPUT, [vertPath]);
		await sleep(2500);
	}
	await ctx.driver.click(ctx.tabId, byText("完成"));
	await sleep(1500);
	return fieldOk("cover", vertPath ? "4:3 + 3:4" : "cover set");
}
var douyinAdapter = {
	id: "douyin",
	displayName: "Douyin",
	composeUrl: () => "https://creator.douyin.com/creator-micro/content/upload",
	loginCheck: {
		urlPatterns: [/\/login/iu],
		domExpr: `/扫码登录/.test(document.body.innerText) && /验证码登录|密码登录/.test(document.body.innerText)`
	},
	readyExpr: () => `!!document.querySelector('input[type=file]')`,
	async uploadInitialMedia(ctx) {
		const video = ctx.job.assets.find((a) => a.mimeType.startsWith("video/"));
		if (!video?.localPath) return [fieldMissing("video", "Douyin requires a local video file")];
		await ctx.driver.setFiles(ctx.tabId, `document.querySelector('input[type=file]')`, [video.localPath]);
		if (!await ctx.driver.waitFor(ctx.tabId, `!!(${TITLE$4})`, { timeoutMs: 3e4 })) return [fieldMissing("video", "Douyin form did not appear after video upload")];
		await sleep(1200);
		return [fieldOk("video", video.fileName)];
	},
	async fillFields(ctx) {
		const results = [];
		const { payload } = ctx.job;
		results.push(await fillControlledField(ctx, {
			field: "title",
			elemExpr: TITLE$4,
			value: payload.title,
			maxLength: 30
		}), await fillProseText(ctx, {
			field: "body",
			elemExpr: EDITOR$4,
			text: payload.plainText.slice(0, 1e3)
		}));
		if (payload.tags.length > 0) {
			await ctx.driver.pressKey(ctx.tabId, "Enter");
			const { picked } = await pickTopicsAutocomplete(ctx, {
				topics: payload.tags,
				itemsExpr: `[...document.querySelectorAll('[class*=mention-suggest] [class*=tag-hash]')]`,
				realClick: true,
				maxTopics: 5
			});
			const mentions = await ctx.driver.evaluate(ctx.tabId, `new Set([...document.querySelectorAll('[data-mention]')].map((e) => e.innerText.trim()).filter(Boolean)).size`);
			results.push(fieldOk("tags", `${mentions || picked.length}/${Math.min(payload.tags.length, 5)} topics`));
		}
		const cover = await applyCovers(ctx);
		if (cover) results.push(cover);
		if (payload.scheduledAt) results.push(await applySchedule$5(ctx, payload.scheduledAt));
		return results;
	},
	uploadDoneExpr: `!document.body.innerText.includes('上传过程中')`,
	publishButtonExpr: byText("发布")
};
// browser-extensions/knovum-publish/src/adapters/platforms/instagram.ts
var DLG_TEXT = `[...document.querySelectorAll('[role=dialog]')].map((d) => d.innerText).join('\\n')`;
var svgByLabels = (labels) => `(${JSON.stringify(labels)}.map((l) => [...document.querySelectorAll('svg[aria-label="' + l + '"]')].filter((e) => e.getClientRects().length > 0).at(-1)).find(Boolean) || null)`;
var NEW_POST_SVG = svgByLabels(["新帖子", "New post"]);
var CROP_SVG = svgByLabels([
	"选择“裁剪”",
	"Select crop",
	"Select Crop"
]);
var CAPTION = `document.querySelector('[role=dialog] [contenteditable=true]')`;
function pad2(n) {
	return String(n).padStart(2, "0");
}
var POLARIS_UPLOAD_PATCH = `(async () => {
  let m;
  try { m = require('PolarisInstajax'); } catch { return 'no-module'; }
  if (m.__knovumPatched) return 'already';
  const urls = performance.getEntriesByType('resource').map((e) => e.name).filter((u) => /\\.js(\\?|$)/.test(u));
  let buggy = false;
  for (const u of urls) {
    try {
      const t = await (await fetch(u, { cache: 'force-cache' })).text();
      if (t.includes('rupload_igvideo/') && /JSON\\.parse\\(String\\(\\w\\)\\)\\.offset/.test(t)) {
        buggy = true;
        break;
      }
    } catch {}
  }
  if (!buggy) return 'fixed';
  const orig = m.get_UNTYPED;
  m.get_UNTYPED = function (url) {
    const p = orig.apply(this, arguments);
    return String(url).includes('rupload_igvideo')
      ? p.then((r) => (r && typeof r === 'object' ? JSON.stringify(r) : r))
      : p;
  };
  m.__knovumPatched = true;
  return 'patched';
})()`;
async function applySchedule$4(ctx, epochMs) {
	const s = toBeijingTime(epochMs);
	const labelExpr = anyText([
		"定时发布内容",
		"Schedule this post",
		"Schedule post"
	]);
	const switchExpr = `(() => {
    let c = ${labelExpr};
    for (let i = 0; i < 4 && c; i += 1) {
      c = c.parentElement;
      const b = c && c.querySelector('input[role=switch], input[type=checkbox]');
      if (b) return b;
    }
    return null;
  })()`;
	const on = await ctx.driver.evaluate(ctx.tabId, `(() => { const b = ${switchExpr}; return b ? b.checked : null; })()`);
	if (on === null) return fieldMissing("schedule", "Instagram schedule switch not found");
	if (!on) {
		await ctx.driver.click(ctx.tabId, switchExpr);
		await sleep(600);
	}
	const hoursExpr = `document.querySelector('[role=dialog] input[aria-label=Hours]')`;
	const minsExpr = `document.querySelector('[role=dialog] input[aria-label=Minutes]')`;
	if (!await ctx.driver.waitFor(ctx.tabId, `!!(${hoursExpr})`, { timeoutMs: 8e3 })) return fieldMissing("schedule", "Instagram schedule time inputs did not appear");
	await ctx.driver.click(ctx.tabId, `[...document.querySelectorAll('[role=dialog] *')].filter((e) => e.childElementCount === 0 && /^\\d{4}年\\d{1,2}月\\d{1,2}日|^[A-Z][a-z]+day, /.test(e.textContent.trim())).at(-1) || null`);
	const cal = `[...document.querySelectorAll('[role=dialog]')].find((d) => d.querySelector('[role=grid]')) || null`;
	if (await ctx.driver.waitFor(ctx.tabId, `!!(${cal})`, { timeoutMs: 5e3 })) {
		const wantMonth = `${s.y}年${s.m}月`;
		await repeatUntil(12, async () => {
			if (await ctx.driver.evaluate(ctx.tabId, `((${cal}).innerText.match(/\\d{4}年\\d{1,2}月/) || [''])[0]`) === wantMonth) return true;
			await ctx.driver.click(ctx.tabId, `document.querySelector('button[aria-label="Next month"], button[aria-label="下个月"]')`);
			await sleep(500);
			return false;
		});
		const dayCell = `(() => {
      const cells = [...(${cal}).querySelectorAll('[role=gridcell]')];
      const start = cells.findIndex((e) => e.innerText.trim() === '1');
      return cells.slice(Math.max(0, start)).find((e) => e.innerText.trim() === '${s.d}' && e.getAttribute('aria-disabled') !== 'true') || null;
    })()`;
		await ctx.driver.click(ctx.tabId, dayCell);
		await sleep(600);
	}
	await ctx.driver.click(ctx.tabId, hoursExpr);
	await ctx.driver.typeDigits(ctx.tabId, pad2(s.hh));
	await ctx.driver.click(ctx.tabId, minsExpr);
	await ctx.driver.typeDigits(ctx.tabId, pad2(s.mm));
	await ctx.driver.click(ctx.tabId, labelExpr);
	await sleep(500);
	return fieldOk("schedule", s.text);
}
async function advanceThroughCropAndCover(ctx, coverPath) {
	if (await ctx.driver.evaluate(ctx.tabId, `/Reels 的形式分享|shared as reels/i.test(${DLG_TEXT})`)) {
		await ctx.driver.click(ctx.tabId, anyText(["确定", "OK"]));
		await sleep(500);
	}
	await ctx.driver.click(ctx.tabId, CROP_SVG);
	await sleep(400);
	await ctx.driver.click(ctx.tabId, anyText(["原版", "Original"]));
	await sleep(400);
	await ctx.driver.click(ctx.tabId, CROP_SVG);
	await sleep(400);
	await ctx.driver.click(ctx.tabId, anyText(["继续", "Next"]));
	await sleep(1500);
	if (coverPath) {
		const coverInput = `document.querySelector('[role=dialog] input[type=file][accept="image/jpeg,image/png"]')`;
		if (await ctx.driver.waitFor(ctx.tabId, `!!(${coverInput})`, { timeoutMs: 15e3 })) {
			await ctx.driver.setFiles(ctx.tabId, coverInput, [coverPath]);
			await sleep(2500);
		}
	}
	await ctx.driver.click(ctx.tabId, anyText(["继续", "Next"]));
}
var instagramAdapter = {
	id: "instagram",
	displayName: "Instagram",
	composeUrl: () => "https://www.instagram.com/",
	loginCheck: {
		urlPatterns: [/\/accounts\/login/iu],
		domExpr: `!!document.querySelector('input[name="username"], input[name="email"], input[type="password"]')`
	},
	readyExpr: () => `!!(${NEW_POST_SVG})`,
	async uploadInitialMedia(ctx) {
		const video = ctx.job.assets.find((a) => a.mimeType.startsWith("video/"));
		const images = ctx.job.assets.filter((a) => a.mimeType.startsWith("image/"));
		const media = video ? [video] : images.slice(0, 10);
		if (media.length === 0) return [fieldMissing("media", "Instagram requires at least 1 video or image")];
		await ctx.driver.click(ctx.tabId, NEW_POST_SVG);
		await sleep(800);
		const postItem = anyText(["帖子", "Post"], 400);
		if (await ctx.driver.waitFor(ctx.tabId, `!!(${postItem})`, { timeoutMs: 8e3 })) {
			await sleep(600);
			await ctx.driver.click(ctx.tabId, postItem);
		}
		const fileInput = `document.querySelector('[role=dialog] input[type=file]')`;
		if (!await ctx.driver.waitFor(ctx.tabId, `!!(${fileInput})`, { timeoutMs: 18e3 })) return [fieldMissing("media", "Instagram create modal did not open")];
		await ctx.driver.setFiles(ctx.tabId, fileInput, media.map((m) => m.localPath));
		if (!await ctx.driver.waitFor(ctx.tabId, `!!(${CROP_SVG})`, {
			timeoutMs: 9e4,
			intervalMs: 1e3
		})) return [fieldMismatch("media", "crop stage", "did not load")];
		await sleep(1200);
		await advanceThroughCropAndCover(ctx, video ? images[0]?.localPath : void 0);
		if (!await ctx.driver.waitFor(ctx.tabId, `!!(${CAPTION})`, { timeoutMs: 25e3 })) return [fieldMissing("body", "Instagram caption step did not open")];
		return [fieldOk(video ? "video" : "images", `${media.length} file(s) · Original ratio`)];
	},
	async fillFields(ctx) {
		const results = [];
		const { payload } = ctx.job;
		const tagsLine = payload.tags.length > 0 ? `\n\n${payload.tags.map((t) => `#${t}`).join(" ")}` : "";
		const caption = `${payload.plainText.trim()}${tagsLine}`.slice(0, 2200);
		await ctx.driver.click(ctx.tabId, CAPTION);
		results.push(await fillProseText(ctx, {
			field: "body",
			elemExpr: CAPTION,
			text: caption
		}));
		await ctx.driver.click(ctx.tabId, anyText([
			"新 Reels",
			"New reel",
			"创建新帖子",
			"Create new post"
		]));
		await ctx.driver.evaluate(ctx.tabId, POLARIS_UPLOAD_PATCH).catch(() => void 0);
		if (payload.scheduledAt) results.push(await applySchedule$4(ctx, payload.scheduledAt));
		return results;
	},
	publishButtonExpr: anyText([
		"预设发布时间",
		"Schedule",
		"分享",
		"Share"
	])
};
// browser-extensions/knovum-publish/src/adapters/platforms/juejin.ts
var TITLE$3 = qAny(["input.title-input", "input[placeholder*=\"输入文章标题\"]"]);
var EDITOR$3 = qAny([
	".bytemd-editor .cm-content",
	".bytemd-editor .CodeMirror",
	".CodeMirror",
	".bytemd-editor textarea"
]);
var juejinAdapter = {
	id: "juejin",
	displayName: "Juejin",
	composeUrl: () => "https://juejin.cn/editor/drafts/new?v=2",
	loginCheck: {
		urlPatterns: [/\/login/iu],
		domExpr: `!!document.querySelector('.auth-modal-box, .login-dialog')`
	},
	readyExpr: () => `!!(${TITLE$3}) && !!(${EDITOR$3})`,
	async fillFields(ctx) {
		const results = [];
		const { payload } = ctx.job;
		results.push(await fillControlledField(ctx, {
			field: "title",
			elemExpr: TITLE$3,
			value: payload.title,
			maxLength: 100
		}));
		const cdn = await resolveMarkdownImagesToCdn(ctx, EDITOR$3, payload.bodyMarkdown);
		if (cdn.uploaded > 0 || cdn.unresolved > 0) results.push(cdn.unresolved === 0 ? fieldOk("images", `${cdn.uploaded} CDN image(s)`) : fieldMismatch("images", `${cdn.uploaded + cdn.unresolved} CDN images`, `${cdn.uploaded} uploaded`, "Some local images could not be uploaded to Juejin CDN"));
		results.push(await fillCodeMirrorMarkdown(ctx, {
			field: "body",
			elemExpr: EDITOR$3,
			markdown: cdn.markdown
		}));
		return results;
	},
	publishButtonExpr: qAny([
		"button.xitu-btn:not(.btn-drafts)",
		"button.publish-btn",
		".publish-popup button"
	])
};
// browser-extensions/knovum-publish/src/adapters/platforms/linkedin.ts
var START_POST = qAny([
	"button.share-box-feed-entry__trigger",
	"button[aria-label*=\"Start a post\"]",
	"button[aria-label*=\"发布动态\"]"
]);
var EDITOR$2 = qAny([
	".tiptap.ProseMirror[contenteditable='true']",
	".share-creation-state__text-editor .ql-editor",
	".ql-editor[contenteditable='true']",
	"[role=\"dialog\"] [role=\"textbox\"][contenteditable=\"true\"]"
]);
var linkedinAdapter = {
	id: "linkedin",
	displayName: "LinkedIn",
	composeUrl: () => "https://www.linkedin.com/feed/?shareActive=true",
	loginCheck: {
		urlPatterns: [
			/\/login/iu,
			/\/uas\/login/iu,
			/\/checkpoint/iu,
			/linkedin\.cn\/incareer/iu
		],
		domExpr: `!!document.querySelector('form.login__form, #username')`
	},
	readyExpr: () => `!!(${EDITOR$2}) || !!(${START_POST})`,
	async fillFields(ctx) {
		const results = [];
		const { payload } = ctx.job;
		if (!await ctx.driver.evaluate(ctx.tabId, `!!(${EDITOR$2})`)) {
			await ctx.driver.click(ctx.tabId, START_POST);
			await ctx.driver.waitFor(ctx.tabId, `!!(${EDITOR$2})`, { timeoutMs: 12e3 });
		}
		const tagsLine = payload.tags.length > 0 ? `\n\n${payload.tags.map((t) => `#${t}`).join(" ")}` : "";
		const text = `${payload.plainText.trim()}${tagsLine}`.slice(0, 3e3);
		results.push(await fillProseText(ctx, {
			field: "body",
			elemExpr: EDITOR$2,
			text
		}));
		const video = ctx.job.assets.find((a) => a.mimeType.startsWith("video/") && a.localPath);
		const images = ctx.job.assets.filter((a) => a.mimeType.startsWith("image/") && a.localPath).slice(0, 9);
		const chosen = video ? [video] : images;
		if (chosen.length > 0) {
			const mediaTrigger = qAny([
				"button[aria-label*=\"Add media\"]",
				"button[aria-label*=\"Add a video\"]",
				"button[aria-label*=\"媒体\"]",
				"button[aria-label*=\"Media\"]"
			]);
			const inputSel = video ? qAny(["input[type=\"file\"][accept*=\"video\"]", "input[type=\"file\"]"]) : qAny(["input[type=\"file\"][accept*=\"image\"]", "input[type=\"file\"]"]);
			if (!await ctx.driver.evaluate(ctx.tabId, `!!(${inputSel})`)) {
				await ctx.driver.click(ctx.tabId, mediaTrigger);
				await sleep(500);
			}
			if (await ctx.driver.waitFor(ctx.tabId, `!!(${inputSel})`, { timeoutMs: 6e3 })) {
				await ctx.driver.setFiles(ctx.tabId, inputSel, chosen.map((a) => a.localPath));
				results.push(fieldOk(video ? "video" : "images", `${chosen.length} file(s)`));
			}
		}
		return results;
	},
	publishButtonExpr: `document.querySelector('button.share-actions__primary-action, button[aria-label="Post"]') || ${anyText([
		"Post",
		"发布",
		"动态"
	])}`
};
// browser-extensions/knovum-publish/src/adapters/platforms/reddit.ts
var TITLE$2 = deepQAny([
	"post-composer-title textarea[name=\"title\"]",
	"faceplate-textarea-input[name=\"title\"] textarea",
	"textarea[name=\"title\"]",
	"input[name=\"title\"]"
]);
var BODY$2 = deepQAny([
	"div[name=\"body\"][role=\"textbox\"][contenteditable=\"true\"]",
	"shreddit-composer [contenteditable=\"true\"]",
	"div[role=\"textbox\"][contenteditable=\"true\"]",
	"textarea[name=\"body\"]"
]);
async function attachRedditMedia(ctx) {
	const video = ctx.job.assets.find((a) => a.mimeType.startsWith("video/") && a.localPath);
	const images = ctx.job.assets.filter((a) => a.mimeType.startsWith("image/") && a.localPath).slice(0, 4);
	const chosen = video ? [video] : images;
	if (chosen.length === 0) return null;
	const trigger = deepQAny([video ? "post-composer-toolbar-button-video" : "post-composer-toolbar-button-image"]);
	const inputExpr = deepQAny([video ? "input[type=\"file\"][accept*=\"video\"]" : "input[type=\"file\"][accept*=\"image\"]", "input[type=\"file\"]"]);
	if (!await ctx.driver.evaluate(ctx.tabId, `!!(${inputExpr})`)) {
		await ctx.driver.click(ctx.tabId, trigger);
		await sleep(500);
	}
	if (!await ctx.driver.waitFor(ctx.tabId, `!!(${inputExpr})`, { timeoutMs: 6e3 })) return null;
	await ctx.driver.setFiles(ctx.tabId, inputExpr, chosen.map((a) => a.localPath));
	return fieldOk(video ? "video" : "images", `${chosen.length} file(s)`);
}
var redditAdapter = {
	id: "reddit",
	displayName: "Reddit",
	composeUrl: (job) => {
		const sub = job.payload.subreddit?.trim().replace(/^r\//u, "");
		return sub ? `https://www.reddit.com/r/${encodeURIComponent(sub)}/submit` : "https://www.reddit.com/submit";
	},
	loginCheck: {
		urlPatterns: [/\/login/iu, /\/register/iu],
		domExpr: `!!(${deepQAny([
			"shreddit-login",
			"input[name=\"username\"]",
			"input[name=\"password\"]"
		])})`
	},
	readyExpr: () => `!!(${TITLE$2})`,
	async fillFields(ctx) {
		const { payload } = ctx.job;
		const results = [await fillControlledField(ctx, {
			field: "title",
			elemExpr: TITLE$2,
			value: payload.title,
			maxLength: 300
		})];
		if (payload.bodyHtml || payload.plainText) results.push(await fillRichHtml(ctx, {
			field: "body",
			elemExpr: BODY$2,
			html: payload.bodyHtml,
			plainText: payload.plainText || payload.bodyMarkdown
		}));
		const media = await attachRedditMedia(ctx);
		if (media) results.push(media);
		return results;
	},
	publishButtonExpr: deepQAny([
		"r-post-form-submit-button button",
		"button#submit-post-button",
		"button[slot=\"submit-button\"]"
	])
};
// browser-extensions/knovum-publish/src/adapters/platforms/wechat-channels.ts
var ROOT = `document.querySelector('wujie-app')?.shadowRoot`;
var VIDEO_INPUT = `${ROOT}?.querySelector('input[type=file][accept^=video]') || null`;
var SHORT_TITLE = `${ROOT}?.querySelector('input[placeholder="填写短标题有机会获得更多流量"]') || null`;
var EDITOR$1 = `${ROOT}?.querySelector('.input-editor') || null`;
var IMG_INPUT = `[...(${ROOT}?.querySelectorAll('input[type=file]') || [])].find((i) => /image/.test(i.accept)) || null`;
async function applySchedule$3(ctx, epochMs) {
	const s = toBeijingTime(epochMs);
	const w = `${ROOT}?.querySelector('.post-time-wrap')`;
	await ctx.driver.evaluate(ctx.tabId, `(() => { const l = [...(${w}?.querySelectorAll('label') || [])].find((x) => x.textContent.trim() === '定时'); if (l) l.click(); return true; })()`);
	const dateInput = `${w}?.querySelector('input[placeholder="请选择发表时间"]')`;
	if (!await ctx.driver.waitFor(ctx.tabId, `!!(${dateInput})`, { timeoutMs: 5e3 })) return fieldMissing("schedule", "Channels schedule input not found");
	await ctx.driver.evaluate(ctx.tabId, `(${dateInput})?.focus()`);
	await ctx.driver.fireMouseSeq(ctx.tabId, dateInput);
	await sleep(500);
	const wantMonth = `${s.y}年${s.m}月`;
	await repeatUntil(3, async () => {
		if (await ctx.driver.evaluate(ctx.tabId, `[...(${w}?.querySelectorAll('.weui-desktop-picker__panel__label') || [])].map((e) => e.textContent.trim()).join('')`) === wantMonth) return true;
		await ctx.driver.fireMouseSeq(ctx.tabId, `${w}?.querySelector('.weui-desktop-picker__panel__hd .weui-desktop-btn__icon__right')`);
		await sleep(350);
		return false;
	});
	await ctx.driver.fireMouseSeq(ctx.tabId, `[...(${w}?.querySelectorAll('.weui-desktop-picker__table a') || [])].find((a) => a.textContent.trim() === '${s.d}' && !/faded|disabled/.test(a.className)) || null`);
	await sleep(450);
	await ctx.driver.fireMouseSeq(ctx.tabId, `${w}?.querySelector('input[placeholder="请选择时间"]')`);
	await sleep(450);
	const pick = (cls, val) => `[...(${w}?.querySelectorAll('.weui-desktop-picker__time__${cls} li') || [])].find((l) => l.textContent.trim() === '${String(val).padStart(2, "0")}') || null`;
	await ctx.driver.fireMouseSeq(ctx.tabId, pick("hour", s.hh));
	await sleep(300);
	await ctx.driver.fireMouseSeq(ctx.tabId, pick("minute", s.mm));
	await sleep(400);
	await ctx.driver.fireMouseSeq(ctx.tabId, `${w}?.querySelector('.label')`);
	await sleep(300);
	const got = await ctx.driver.evaluate(ctx.tabId, `(${w}?.querySelector('input[type=text]')?.value || '').trim()`);
	return got === s.text ? fieldOk("schedule", got) : fieldMismatch("schedule", s.text, got || "unset");
}
var wechatChannelsAdapter = {
	id: "wechat_channels",
	displayName: "WeChat Channels",
	composeUrl: () => "https://channels.weixin.qq.com/platform/post/create",
	loginCheck: {
		urlPatterns: [/\/login/iu],
		domExpr: `/扫码登录/.test(document.body.innerText)`
	},
	readyExpr: () => `!!(${VIDEO_INPUT})`,
	async uploadInitialMedia(ctx) {
		const video = ctx.job.assets.find((a) => a.mimeType.startsWith("video/"));
		if (!video?.localPath) return [fieldMissing("video", "WeChat Channels requires a local video file")];
		await ctx.driver.setFiles(ctx.tabId, VIDEO_INPUT, [video.localPath]);
		if (!await ctx.driver.waitFor(ctx.tabId, `!!(${SHORT_TITLE}) && !!(${EDITOR$1})`, { timeoutMs: 3e4 })) return [fieldMissing("video", "Channels form did not appear after upload")];
		await sleep(1200);
		return [fieldOk("video", video.fileName)];
	},
	async fillFields(ctx) {
		const results = [];
		const { payload } = ctx.job;
		results.push(await fillControlledField(ctx, {
			field: "title",
			elemExpr: SHORT_TITLE,
			value: payload.title,
			maxLength: 16
		}));
		results.push(await fillProseText(ctx, {
			field: "body",
			elemExpr: EDITOR$1,
			text: payload.plainText.slice(0, 1e3)
		}));
		if (payload.tags.length > 0) {
			await ctx.driver.pressKey(ctx.tabId, "Enter");
			await runSequential(payload.tags.slice(0, 8).map((raw) => raw.replace(/^#+/u, "").trim()).filter(Boolean), async (tag) => {
				await ctx.driver.insertText(ctx.tabId, `#${tag} `);
				await sleep(350);
			});
			const topicCount = await ctx.driver.evaluate(ctx.tabId, `(${EDITOR$1})?.querySelectorAll('.topic, [class*=topic]').length || 0`);
			results.push(fieldOk("tags", `${topicCount} highlighted`));
		}
		if (payload.scheduledAt) results.push(await applySchedule$3(ctx, payload.scheduledAt));
		return results;
	},
	uploadDoneExpr: `!(${ROOT}?.textContent || '').includes('取消上传')`,
	async afterUpload(ctx) {
		const covers = ctx.job.assets.filter((a) => a.mimeType.startsWith("image/"));
		const vert = covers.find((a) => (a.height ?? 0) > (a.width ?? 0)) ?? covers[0];
		const horiz = covers.find((a) => (a.width ?? 0) > (a.height ?? 0));
		const results = [];
		const setCoverSlot = async (wrapSel, filePath, label) => {
			if (!await ctx.driver.click(ctx.tabId, `${ROOT}?.querySelector('${wrapSel} .edit-btn')`)) {
				results.push(fieldMissing("cover", `${label} edit button not found`));
				return;
			}
			await sleep(1200);
			await ctx.driver.click(ctx.tabId, byText("直接编辑", ROOT));
			if (!await ctx.driver.waitFor(ctx.tabId, `!!(${IMG_INPUT})`, { timeoutMs: 15e3 })) {
				results.push(fieldMissing("cover", `${label} dialog did not open`));
				return;
			}
			await sleep(700);
			await ctx.driver.setFiles(ctx.tabId, IMG_INPUT, [filePath]);
			await sleep(3e3);
			await ctx.driver.click(ctx.tabId, byText("确认", ROOT));
			await sleep(1800);
			results.push(fieldOk("cover", label));
		};
		if (vert?.localPath) await setCoverSlot(".vertical-cover-wrap", vert.localPath, "3:4 vertical");
		if (horiz?.localPath) await setCoverSlot(".horizon-cover-wrap", horiz.localPath, "4:3 horizontal");
		return results;
	},
	publishButtonExpr: byText("发表", ROOT)
};
// browser-extensions/knovum-publish/src/engine/image-cdn-upload.ts
var LOCAL_IMG_TAG_RE = /<img\b[^>]*>/giu;
var LOCAL_SRC_RE = /^(?:asset:|https?:\/\/asset\.localhost|file:|knovum-node:)/iu;
function matchAssetForTag(tag, byId, images) {
	const idMatch = /data-knovum-asset-id="([^"]+)"/iu.exec(tag);
	if (idMatch?.[1]) {
		const byIdHit = byId.get(idMatch[1]);
		if (byIdHit) return byIdHit;
	}
	const srcMatch = /src="([^"]+)"/iu.exec(tag);
	if (!srcMatch?.[1] || !LOCAL_SRC_RE.test(srcMatch[1])) return void 0;
	let decoded = srcMatch[1];
	try {
		decoded = decodeURIComponent(decoded);
	} catch {}
	const norm = decoded.replace(/\\/gu, "/");
	return images.find((asset) => norm.endsWith(`/${asset.fileName}`) || norm.endsWith(asset.fileName));
}
async function uploadImageViaPageOrigin(ctx, platform, asset, base64) {
	const expr = platform === "wechat_official" ? `(async () => {
          const token = /[?&]token=([^&]+)/.exec(location.href)?.[1];
          if (!token) return null;
          const bin = atob(${JSON.stringify(base64)});
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
          const file = new File([bytes], ${JSON.stringify(asset.fileName)}, { type: ${JSON.stringify(asset.mimeType)} });
          const form = new FormData();
          form.append("type", file.type || "image/png");
          form.append("name", file.name);
          form.append("file", file, file.name);
          const url = "https://mp.weixin.qq.com/cgi-bin/filetransfer?action=upload_material&f=json&scene=8&writetype=doublewrite&groupid=1&ticket_id=&ticket=&svr_time=&token=" + encodeURIComponent(token) + "&lang=zh_CN";
          const res = await fetch(url, { method: "POST", credentials: "include", body: form });
          if (!res.ok) return null;
          const data = await res.json();
          const cdn = data.cdn_url || data.url;
          return typeof cdn === "string" && /^https?:\\/\\//i.test(cdn) ? cdn : null;
        })()` : `(async () => {
          const bin = atob(${JSON.stringify(base64)});
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
          const file = new File([bytes], ${JSON.stringify(asset.fileName)}, { type: ${JSON.stringify(asset.mimeType)} });
          const form = new FormData();
          form.append("picture", file, file.name);
          form.append("source", "article");
          const res = await fetch("https://zhuanlan.zhihu.com/api/uploaded_images", {
            method: "POST",
            credentials: "include",
            headers: { "x-requested-with": "fetch" },
            body: form,
          });
          if (!res.ok) return null;
          const data = await res.json();
          const cdn = data.src || data.watermark_src;
          return typeof cdn === "string" && /^https?:\\/\\//i.test(cdn) ? cdn : null;
        })()`;
	try {
		return await ctx.driver.evaluate(ctx.tabId, expr);
	} catch {
		return null;
	}
}
/**
* Replaces local `asset://` image tags in `bodyHtml` with real platform CDN URLs by uploading
* inside the logged-in page's origin before pasting HTML into the editor.
*/
async function resolveInlineImagesToCdn(ctx, platform, bodyHtml) {
	const images = ctx.job.assets.filter((a) => a.mimeType.startsWith("image/"));
	if (images.length === 0 || !bodyHtml.includes("<img")) return {
		html: bodyHtml,
		uploaded: 0,
		unresolved: 0
	};
	const byId = new Map(images.map((a) => [a.assetId, a]));
	const needed = /* @__PURE__ */ new Map();
	for (const match of bodyHtml.matchAll(LOCAL_IMG_TAG_RE)) {
		const asset = matchAssetForTag(match[0], byId, images);
		if (asset) needed.set(asset.assetId, asset);
	}
	if (needed.size === 0) return {
		html: bodyHtml,
		uploaded: 0,
		unresolved: 0
	};
	await ctx.report({
		status: "uploading_assets",
		stepMessage: `Uploading ${needed.size} inline image(s) to ${platform} CDN…`
	});
	const uploadedUrls = /* @__PURE__ */ new Map();
	await runSequential([...needed.values()], async (asset) => {
		const b64 = await ctx.readAssetBase64(asset);
		if (!b64) return;
		const cdn = await uploadImageViaPageOrigin(ctx, platform, asset, b64);
		if (cdn) uploadedUrls.set(asset.assetId, cdn);
	});
	let unresolved = 0;
	return {
		html: bodyHtml.replace(LOCAL_IMG_TAG_RE, (tag) => {
			const asset = matchAssetForTag(tag, byId, images);
			if (!asset) return tag;
			const cdn = uploadedUrls.get(asset.assetId);
			if (!cdn) {
				unresolved += 1;
				return tag;
			}
			const srcMatch = /src="([^"]+)"/iu.exec(tag);
			return srcMatch ? tag.replace(srcMatch[0], `src="${cdn}"`) : tag;
		}),
		uploaded: uploadedUrls.size,
		unresolved
	};
}
// browser-extensions/knovum-publish/src/adapters/platforms/wechat-official.ts
var TITLE_PM = qAny([".title-editor__input .ProseMirror[contenteditable='true']"]);
var TITLE_INPUT = qAny(["#title", "input[placeholder*=\"标题\"]"]);
var DIGEST = qAny([
	"#js_description",
	"textarea[name=\"digest\"]",
	"textarea[placeholder*=\"摘要\"]"
]);
var BODY$1 = `(() => {
  const selectors = [
    "#edui1_iframeholder .ProseMirror[contenteditable='true']",
    ".edui-editor-iframeholder .ProseMirror[contenteditable='true']",
    ".js_pmEditorArea .ProseMirror[contenteditable='true']",
    ".edui-editor .ProseMirror[contenteditable='true']",
    "#edui1_iframeholder iframe",
    "iframe#ueditor_0",
    ".edui-body-container[contenteditable='true']",
  ];
  for (const s of selectors) {
    const el = document.querySelector(s);
    if (el) return el;
  }
  return [...document.querySelectorAll('.ProseMirror[contenteditable="true"]')].find(
    (el) => !el.closest('.title-editor__input'),
  ) || null;
})()`;
var wechatOfficialAdapter = {
	id: "wechat_official",
	displayName: "WeChat Official Account",
	composeUrl: () => "https://mp.weixin.qq.com/",
	loginCheck: {
		urlPatterns: [/\/cgi-bin\/loginpage/iu, /\/cgi-bin\/bizlogin/iu],
		domExpr: `!!document.querySelector('.login_frame, .login__type__container__scan, form[name="login"], .weui-desktop-account__login')`
	},
	async resolveRedirect(_ctx, currentUrl) {
		if (!currentUrl.includes("mp.weixin.qq.com") || currentUrl.includes("appmsg_edit")) return null;
		const token = /[?&]token=([^&]+)/u.exec(currentUrl)?.[1];
		if (!token) return null;
		return `https://mp.weixin.qq.com/cgi-bin/appmsg?t=media/appmsg_edit_v2&action=edit&isNew=1&type=77&token=${encodeURIComponent(token)}&lang=zh_CN`;
	},
	readyExpr: () => `!!(${BODY$1})`,
	async fillFields(ctx) {
		const results = [];
		const { payload } = ctx.job;
		if (payload.title) {
			if (await ctx.driver.evaluate(ctx.tabId, `!!(${TITLE_PM})`)) results.push(await fillProseText(ctx, {
				field: "title",
				elemExpr: TITLE_PM,
				text: [...payload.title].slice(0, 64).join(""),
				clearFirst: true
			}));
			else results.push(await fillControlledField(ctx, {
				field: "title",
				elemExpr: TITLE_INPUT,
				value: payload.title,
				maxLength: 64
			}));
		}
		if (payload.digest) results.push(await fillControlledField(ctx, {
			field: "digest",
			elemExpr: DIGEST,
			value: payload.digest,
			maxLength: 120,
			preferSetter: true
		}));
		const cdn = await resolveInlineImagesToCdn(ctx, "wechat_official", payload.bodyHtml);
		results.push(await fillRichHtml(ctx, {
			field: "body",
			elemExpr: BODY$1,
			html: cdn.html,
			plainText: payload.plainText
		}));
		const cover = ctx.job.assets.find((a) => a.mimeType.startsWith("image/") && a.localPath);
		if (cover) {
			const coverInput = qAny(["input[type=\"file\"][accept*=\"image\"]", "input[type=\"file\"]"]);
			if (await ctx.driver.evaluate(ctx.tabId, `!!(${coverInput})`)) {
				await ctx.driver.setFiles(ctx.tabId, coverInput, [cover.localPath]);
				results.push(fieldOk("cover", cover.fileName));
			}
		}
		return results;
	},
	publishButtonExpr: qAny([
		"button.mass_send",
		"#js_send button",
		"#js_submit button"
	])
};
// browser-extensions/knovum-publish/src/engine/x-article-engine.ts
/**
* Battle-tested Draft.js React fiber engine ported from `mdldm-maitian-publisher/lib/engine.js`
* for X Long-Form Articles (`x.com/compose/articles/edit/...`).
* Controls Draft.js `editorState`/`onChange` directly, uses zero-width guard against Markdown
* hijack, polls `state()` after every segment, and rolls back with `undo()` on overwrite.
*/
var X_ARTICLE_RUNTIME_FN = `function __knovumXArticle(cmd, arg) {
  const ZW = "\\u200B";
  const composer = () => document.querySelector('[data-testid="composer"]');
  const titleBox = () => [...document.querySelectorAll("textarea")].find((t) => /title|标题/i.test(t.placeholder || ""));
  const coverInput = () => document.querySelector('input[data-testid="fileInput"]');
  const button = (label, root = document) =>
    [...root.querySelectorAll('[role=button],button')].find(
      (b) => (b.getAttribute("aria-label") || b.innerText || "").trim() === label,
    );
  const draft = () => {
    const ed = composer();
    if (!ed) return null;
    const key = Object.keys(ed).find((k) => k.startsWith("__reactFiber"));
    for (let f = ed[key]; f; f = f.return) {
      const p = f.memoizedProps;
      if (p && p.editorState && typeof p.onChange === "function") return p;
    }
    return null;
  };
  const push = (fn, changeType = "insert-fragment") => {
    const p = draft(), es = p.editorState, c = es.getCurrentContent();
    p.onChange(es.constructor.push(es, c.set("blockMap", fn(c.getBlockMap(), c)), changeType));
  };
  const selectEnd = () => {
    const p = draft(), es = p.editorState, last = es.getCurrentContent().getLastBlock();
    const sel = es.getSelection().merge({
      anchorKey: last.getKey(), focusKey: last.getKey(),
      anchorOffset: last.getLength(), focusOffset: last.getLength(), isBackward: false, hasFocus: true,
    });
    p.onChange(es.constructor.forceSelection(es, sel));
  };
  const appendEmpty = () => {
    const p = draft(), es = p.editorState, c = es.getCurrentContent(), last = c.getLastBlock();
    if (last.getType() === "unstyled" && last.getText() === "") return;
    const key = Math.random().toString(36).slice(2, 7);
    const block = last.merge({ key, type: "unstyled", text: "", depth: 0, characterList: last.getCharacterList().clear(), data: last.getData().clear() });
    const sel = es.getSelection().merge({ anchorKey: key, focusKey: key, anchorOffset: 0, focusOffset: 0, isBackward: false, hasFocus: true });
    const next = es.constructor.push(es, c.set("blockMap", c.getBlockMap().set(key, block)), "split-block");
    p.onChange(es.constructor.forceSelection(next, sel));
  };
  const paste = (dt) => {
    setTimeout(() => {
      const ed = composer();
      ed.focus();
      selectEnd();
      ed.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    }, 150);
  };
  const fileFrom = ({ b64, name, mime }) => {
    const bin = atob(b64), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) u[i] = bin.charCodeAt(i);
    return new File([u], name, { type: mime });
  };
  const state = () => {
    const ed = composer();
    if (!ed) return { composer: false };
    const blocks = [...ed.querySelectorAll('[data-block="true"]')];
    return {
      composer: true, draftOk: !!draft(), blocks: blocks.length, imgs: ed.querySelectorAll("img").length,
      busy: !!document.querySelector("[role=progressbar]"), textBlocks: blocks.filter((b) => b.innerText.trim()).length,
      hasCover: !!button("Remove photo"), dialogs: document.querySelectorAll("[role=dialog]").length,
      title: (titleBox() || {}).value || "",
    };
  };
  switch (cmd) {
    case "state": return state();
    case "setTitle": {
      const ta = titleBox();
      if (!ta) return { ok: false };
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(ta, arg);
      ta.dispatchEvent(new Event("input", { bubbles: true }));
      return { ok: true };
    }
    case "pasteHTML": {
      const html = "<p>" + ZW + "</p>" + arg;
      const dt = new DataTransfer();
      dt.setData("text/html", html);
      const plain = html.replace(/<br\\s*\\/?>/g, "\\n").replace(/<[^>]+>/g, "\\n")
        .split("\\n").filter((l) => l.trim()).map((l) => ZW + l).join("\\n");
      dt.setData("text/plain", plain);
      paste(dt);
      return { ok: true };
    }
    case "pasteImage": {
      appendEmpty();
      const dt = new DataTransfer();
      dt.items.add(fileFrom(arg));
      setTimeout(() => paste(dt), 100);
      return { ok: true };
    }
    case "setCover": {
      const rm = button("Remove photo");
      if (rm) rm.click();
      const inp = coverInput();
      if (!inp) return { ok: false };
      const dt = new DataTransfer();
      dt.items.add(fileFrom(arg));
      setTimeout(() => { inp.files = dt.files; inp.dispatchEvent(new Event("change", { bubbles: true })); }, rm ? 600 : 0);
      return { ok: true };
    }
    case "applyDialog": {
      const d = [...document.querySelectorAll("[role=dialog]")].at(-1);
      const b = d && (button("Apply", d) || button("应用", d));
      if (b) { b.click(); return { ok: true, clicked: true }; }
      return { ok: true, clicked: false };
    }
    case "cleanup": {
      let stripped = 0, removed = 0;
      push((bm) => {
        bm = bm.map((b) => {
          const t = b.getText();
          if (!t.includes(ZW)) return b;
          let cl = b.getCharacterList();
          for (let i = t.length - 1; i >= 0; i -= 1) if (t[i] === ZW) { cl = cl.delete(i); stripped += 1; }
          return b.set("text", t.split(ZW).join("")).set("characterList", cl);
        });
        const lastKey = bm.last().getKey();
        return bm.filter((b, k) => {
          const drop = k !== lastKey && b.getType() === "unstyled" && b.getText().trim() === "";
          if (drop) removed += 1;
          return !drop;
        });
      }, "remove-range");
      return { ok: true, stripped, removed };
    }
    case "undo": {
      const p = draft(), es = p.editorState;
      if (!es.getUndoStack().size) return { ok: false };
      p.onChange(es.constructor.undo(es));
      return { ok: true };
    }
    default: return { ok: false };
  }
}`;
async function execArticle(ctx, cmd, arg = null) {
	return ctx.driver.evaluate(ctx.tabId, `(${X_ARTICLE_RUNTIME_FN})(${JSON.stringify(cmd)}, ${JSON.stringify(arg)})`);
}
function waitArticleState(ctx, predicate, timeoutMs) {
	return pollUntil(async () => {
		const st = await execArticle(ctx, "state");
		return st && predicate(st) ? st : null;
	}, {
		timeoutMs,
		intervalMs: 600
	});
}
async function fillXArticleTitle(ctx) {
	if (!ctx.job.payload.title) return null;
	await execArticle(ctx, "setTitle", ctx.job.payload.title);
	await sleep(300);
	const st = await execArticle(ctx, "state");
	return st.title?.trim() === ctx.job.payload.title.trim() ? fieldOk("title", `${[...ctx.job.payload.title].length} chars`) : fieldMismatch("title", ctx.job.payload.title, st.title || "");
}
async function fillXArticleCover(ctx) {
	const images = ctx.job.assets.filter((a) => a.mimeType.startsWith("image/"));
	const cover = images.find((a) => a.assetId === ctx.job.payload.coverAssetId) ?? images[0];
	if (!cover) return null;
	const b64 = await ctx.readAssetBase64(cover);
	if (!b64) return null;
	await execArticle(ctx, "setCover", {
		b64,
		name: cover.fileName,
		mime: cover.mimeType
	});
	await sleep(1200);
	const dlg = await waitArticleState(ctx, (s) => Boolean(s.hasCover || (s.dialogs ?? 0) > 0), 18e3);
	if (dlg && (dlg.dialogs ?? 0) > 0) {
		await execArticle(ctx, "applyDialog");
		await sleep(1200);
	}
	return await waitArticleState(ctx, (s) => Boolean(s.hasCover && !s.busy), 25e3) ? fieldOk("cover", cover.fileName) : fieldMismatch("cover", cover.fileName, "not applied");
}
async function fillXArticleBody(ctx) {
	const html = ctx.job.payload.bodyHtml.replace(/^<section\b[^>]*>([\s\S]*)<\/section>\s*$/iu, "$1").trim();
	const before = await execArticle(ctx, "state");
	await execArticle(ctx, "pasteHTML", html || `<p>${ctx.job.payload.plainText}</p>`);
	const after = await waitArticleState(ctx, (s) => (s.blocks ?? 0) !== (before.blocks ?? 0) || (s.imgs ?? 0) < (before.imgs ?? 0), 1e4);
	if (!after) return fieldMismatch("body", "article blocks", "no change detected");
	if ((after.blocks ?? 0) < (before.blocks ?? 0) || (after.imgs ?? 0) < (before.imgs ?? 0)) {
		await execArticle(ctx, "undo");
		return fieldMismatch("body", "article blocks", "rolled back overwrite");
	}
	await execArticle(ctx, "cleanup");
	return fieldOk("body", `${(await execArticle(ctx, "state")).textBlocks ?? 0} blocks`);
}
async function fillXArticle(ctx) {
	if (!await waitArticleState(ctx, (s) => Boolean(s.composer && s.draftOk), 2e4)) return [fieldMissing("body", "X Article Draft.js composer did not initialize")];
	const results = [];
	const titleDiag = await fillXArticleTitle(ctx);
	if (titleDiag) results.push(titleDiag);
	const coverDiag = await fillXArticleCover(ctx);
	if (coverDiag) results.push(coverDiag);
	results.push(await fillXArticleBody(ctx));
	return results;
}
// browser-extensions/knovum-publish/src/adapters/platforms/x.ts
function isArticleMode(job) {
	return job.payload.postMode === "article";
}
function editorExprAt(idx) {
	return `(() => {
    const scope = document.querySelector('[role=dialog]') || document;
    const testId = scope.querySelector('[data-testid="tweetTextarea_${idx}"]');
    if (testId) return testId;
    const areas = scope.querySelectorAll('[role=dialog] textarea, textarea[placeholder*="happening"], textarea[placeholder*="发生"]');
    return areas[${idx}] || null;
  })()`;
}
function pickSegmentAssets(allAssets, assetIds, idx) {
	const matched = assetIds.length > 0 ? allAssets.filter((a) => assetIds.includes(a.assetId)) : idx === 0 ? [...allAssets] : [];
	const video = matched.find((a) => a.mimeType.startsWith("video/"));
	return video ? [video] : matched.slice(0, 4);
}
async function applySchedule$2(ctx, epochMs) {
	const s = toBeijingTime(epochMs);
	if (!await ctx.driver.evaluate(ctx.tabId, `(() => { const b = document.querySelector('[data-testid=scheduleOption]'); if (!b) return false; b.click(); return true; })()`) || !await ctx.driver.waitFor(ctx.tabId, `document.querySelectorAll('[role=dialog] select').length >= 5`, { timeoutMs: 12e3 })) return fieldMissing("schedule", "X schedule dialog did not open");
	await sleep(450);
	const want = [
		s.m,
		s.d,
		s.y,
		s.hh,
		s.mm
	].map(String);
	await ctx.driver.evaluate(ctx.tabId, `(() => {
      const vals = ${JSON.stringify(want)};
      const selects = [...document.querySelectorAll('[role=dialog] select')].slice(0, 5);
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
      selects.forEach((el, i) => {
        setter.call(el, vals[i]);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      });
      return true;
    })()`);
	const actual = await ctx.driver.evaluate(ctx.tabId, `[...document.querySelectorAll('[role=dialog] select')].slice(0, 5).map((s) => Number(s.value)).join(',')`);
	const expectedNums = [
		s.m,
		s.d,
		s.y,
		s.hh,
		s.mm
	].join(",");
	if (actual !== expectedNums) return fieldMismatch("schedule", expectedNums, actual || "unset");
	await sleep(400);
	await ctx.driver.evaluate(ctx.tabId, `document.querySelector('[data-testid=scheduledConfirmationPrimaryAction]')?.click()`);
	await sleep(1200);
	const label = await ctx.driver.evaluate(ctx.tabId, `([...document.querySelectorAll('*')].find((e) => e.childElementCount === 0 && /Will send on/.test(e.textContent))?.textContent || '').trim()`);
	return label ? fieldOk("schedule", label) : fieldMismatch("schedule", s.text, "not confirmed");
}
async function fillSingleThreadItem(ctx, seg, idx, results) {
	if (idx > 0) {
		const addBtn = qAny([
			"[data-testid=\"addButton\"]",
			"button[aria-label=\"Add another post\"]",
			"button[aria-label=\"Add post\"]",
			"button[aria-label=\"添加另一条帖子\"]"
		]);
		if (!await ctx.driver.click(ctx.tabId, addBtn)) {
			results.push(fieldMissing(`thread_${idx + 1}`, "Add post button not found"));
			return false;
		}
		if (!await ctx.driver.waitFor(ctx.tabId, `!!(${editorExprAt(idx)})`, { timeoutMs: 8e3 })) {
			results.push(fieldMissing(`thread_${idx + 1}`, "Next thread composer did not open"));
			return false;
		}
	}
	results.push(await fillProseText(ctx, {
		field: idx === 0 ? "post" : `thread_${idx + 1}`,
		elemExpr: editorExprAt(idx),
		text: seg.text
	}));
	const segAssets = pickSegmentAssets(ctx.job.assets, seg.assetIds, idx);
	const paths = segAssets.map((a) => a.localPath).filter(Boolean);
	if (paths.length > 0) {
		const fileInputExpr = `(() => {
      const scope = document.querySelector('[role=dialog]') || document;
      const all = [...scope.querySelectorAll('input[data-testid="fileInput"], input[type=file]')];
      return all[${idx}] || all.at(-1) || null;
    })()`;
		await ctx.driver.setFiles(ctx.tabId, fileInputExpr, paths);
		results.push(fieldOk(idx === 0 ? "media" : `media_${idx + 1}`, `${paths.length} file(s)`));
		await sleep(segAssets[0].mimeType.startsWith("video/") ? 2500 : 700);
	}
	return true;
}
var xAdapter = {
	id: "x",
	displayName: "X",
	composeUrl: (job) => isArticleMode(job) ? "https://x.com/compose/articles" : "https://x.com/compose/post",
	loginCheck: {
		urlPatterns: [
			/\/i\/flow\/login/iu,
			/\/i\/jf\/onboarding/iu,
			/mode=login/iu,
			/\/login/iu
		],
		domExpr: `!!document.querySelector('input[autocomplete="username"], [data-testid="LoginForm_Login_Button"]')`
	},
	readyExpr: (job) => isArticleMode(job) ? `!!document.querySelector('[data-testid="composer"]')` : `!!(${editorExprAt(0)})`,
	async fillFields(ctx) {
		if (isArticleMode(ctx.job)) return fillXArticle(ctx);
		const results = [];
		const { payload } = ctx.job;
		const segments = payload.threadItems.length > 0 ? payload.threadItems : [{
			id: "single",
			text: payload.plainText,
			assetIds: payload.assetIds
		}];
		let stopped = false;
		await runSequential(segments, async (seg, idx) => {
			if (stopped) return;
			if (!await fillSingleThreadItem(ctx, seg, idx, results)) stopped = true;
		});
		if (payload.scheduledAt && segments.length === 1) results.push(await applySchedule$2(ctx, payload.scheduledAt));
		return results;
	},
	uploadDoneExpr: `!/Uploading \\(\\d+%\\)/.test(document.body.innerText)`,
	publishButtonExpr: `document.querySelector('[data-testid="tweetButton"], [data-testid="tweetButtonInline"]') || [...document.querySelectorAll('[role=dialog] button')].filter((b) => !b.getAttribute('aria-label') && /^(Post|Schedule|发布)/.test(b.innerText.trim())).pop() || null`
};
// browser-extensions/knovum-publish/src/adapters/platforms/xiaohongshu.ts
var TITLE$1 = qAny([
	"input[placeholder=\"填写标题会有更多赞哦\"]",
	"input[placeholder*=\"填写标题\"]",
	"input.d-text"
]);
var EDITOR = qAny([
	".tiptap.ProseMirror",
	"#quillEditor .ql-editor",
	"#post-textarea"
]);
function isVideoJob(job) {
	return job.assets.some((a) => a.mimeType.startsWith("video/"));
}
async function applySchedule$1(ctx, epochMs) {
	const s = toBeijingTime(epochMs);
	const sw = `document.querySelector('.post-time-switch-container .d-switch-simulator')`;
	const input = `document.querySelector('.post-time-wrapper .d-datepicker-input-filter input')`;
	if (!await ctx.driver.evaluate(ctx.tabId, `!!(${sw})`)) return fieldMissing("schedule", "Xiaohongshu schedule switch not found");
	if (!await ctx.driver.evaluate(ctx.tabId, `(${sw}).classList.contains('checked')`)) await ctx.driver.fireMouseSeq(ctx.tabId, sw);
	if (!await ctx.driver.waitFor(ctx.tabId, `!!(${input})`, { timeoutMs: 5e3 })) return fieldMissing("schedule", "Schedule datetime input did not appear");
	await ctx.driver.evaluate(ctx.tabId, `(() => { const i = ${input}; i.focus(); i.select(); return true; })()`);
	await ctx.driver.insertText(ctx.tabId, s.text);
	await sleep(350);
	await ctx.driver.pressKey(ctx.tabId, "Enter");
	await sleep(450);
	await ctx.driver.evaluate(ctx.tabId, `(${input}).blur()`);
	await sleep(400);
	const got = await ctx.driver.evaluate(ctx.tabId, `(${input}).value || ''`);
	return got === s.text ? fieldOk("schedule", got) : fieldMismatch("schedule", s.text, got || "unset");
}
var xiaohongshuAdapter = {
	id: "xiaohongshu",
	displayName: "Xiaohongshu",
	composeUrl: (job) => isVideoJob(job) ? "https://creator.xiaohongshu.com/publish/publish?source=official&target=video" : "https://creator.xiaohongshu.com/publish/publish?from=tab_switch&target=image",
	loginCheck: {
		urlPatterns: [/\/login/iu],
		domExpr: `!!document.querySelector('.login-box-container, .qrcode-img, input[placeholder*="手机号"]')`
	},
	readyExpr: () => `!!document.querySelector('input[type=file]') || !!(${TITLE$1})`,
	async uploadInitialMedia(ctx) {
		if (await ctx.driver.evaluate(ctx.tabId, `!!(${TITLE$1})`)) return [];
		const video = ctx.job.assets.find((a) => a.mimeType.startsWith("video/"));
		const images = ctx.job.assets.filter((a) => a.mimeType.startsWith("image/")).slice(0, 18);
		const chosen = video ? [video] : images;
		if (chosen.length === 0) return [fieldMissing("media", "Xiaohongshu requires at least 1 image or video before form appears")];
		const paths = chosen.map((a) => a.localPath).filter(Boolean);
		const fileInputExpr = video ? `document.querySelector('input.upload-input[type=file], input[type=file][accept*=mp4], input[type=file]')` : `document.querySelector('input.upload-input[type=file], input[type=file][accept*=image], input[type=file]')`;
		await ctx.driver.setFiles(ctx.tabId, fileInputExpr, paths);
		if (!await ctx.driver.waitFor(ctx.tabId, `!!(${TITLE$1})`, { timeoutMs: 3e4 })) return [fieldMissing(video ? "video" : "images", "Note editor did not appear after media upload")];
		await sleep(1200);
		await ctx.driver.click(ctx.tabId, byText("我知道了"));
		return [fieldOk(video ? "video" : "images", `${paths.length} file(s)`)];
	},
	async fillFields(ctx) {
		const results = [];
		const { payload } = ctx.job;
		results.push(await fillControlledField(ctx, {
			field: "title",
			elemExpr: TITLE$1,
			value: payload.title,
			maxLength: 20,
			preferSetter: true
		}));
		results.push(await fillProseText(ctx, {
			field: "body",
			elemExpr: EDITOR,
			text: payload.plainText.slice(0, 1e3)
		}));
		if (payload.tags.length > 0) {
			await ctx.driver.pressKey(ctx.tabId, "Enter");
			await ctx.driver.pressKey(ctx.tabId, "Enter");
			const { picked, plain } = await pickTopicsAutocomplete(ctx, {
				topics: payload.tags,
				itemsExpr: `[...document.querySelectorAll('.item')]`,
				maxTopics: 10
			});
			results.push(fieldOk("tags", `${picked.length} linked${plain.length > 0 ? `, ${plain.length} plain` : ""}`));
		}
		if (payload.scheduledAt) results.push(await applySchedule$1(ctx, payload.scheduledAt));
		return results;
	},
	uploadDoneExpr: (job) => isVideoJob(job) ? `(() => {
    const t = document.body.innerText;
    return !t.includes('上传中') && !t.includes('取消上传') && !!document.querySelector('.cover .default');
  })()` : null,
	async afterUpload(ctx) {
		if (!isVideoJob(ctx.job)) return [];
		const cover = ctx.job.assets.find((a) => a.mimeType.startsWith("image/"));
		if (!cover?.localPath) return [];
		await ctx.driver.hover(ctx.tabId, `document.querySelector('.cover .default')`);
		await sleep(600);
		if (!await ctx.driver.click(ctx.tabId, `document.querySelector('.cover-edit-entry-text')`)) return [fieldMissing("cover", "Cover edit button not found")];
		const imgInput = `[...document.querySelectorAll('input[type=file]')].find((i) => /image/.test(i.accept)) || null`;
		if (!await ctx.driver.waitFor(ctx.tabId, `!!(${imgInput})`, { timeoutMs: 2e4 })) return [fieldMissing("cover", "Cover modal did not open")];
		await sleep(1200);
		await ctx.driver.setFiles(ctx.tabId, imgInput, [cover.localPath]);
		await sleep(3e3);
		await ctx.driver.click(ctx.tabId, byText("裁剪"));
		await sleep(800);
		await ctx.driver.click(ctx.tabId, `(${byText("3:4")})?.parentElement || null`);
		await sleep(1e3);
		await ctx.driver.click(ctx.tabId, byText("完成"));
		await sleep(2e3);
		return [fieldOk("cover", await ctx.driver.evaluate(ctx.tabId, `document.body.innerText.includes('封面效果评估通过')`) ? "3:4 passed" : "3:4 applied")];
	},
	publishButtonExpr: `document.querySelector('button.publishBtn, button[class*="publish"]') || ${byText("发布")}`
};
// browser-extensions/knovum-publish/src/adapters/platforms/youtube.ts
function hasVideo(job) {
	return job.assets.some((a) => a.mimeType.startsWith("video/"));
}
function sanitizeYoutubeText(raw) {
	return raw.replace(/</gu, "‹").replace(/>/gu, "›");
}
var STUDIO_BOX = (idx) => `${deepQAll("#textbox[contenteditable]")}[${idx}] || null`;
var TAG_INPUT = deepQAny(["input[aria-label=\"标签\"]", "input[aria-label=\"Tags\"]"]);
async function applySchedule(ctx, epochMs) {
	const s = toBeijingTime(epochMs);
	await ctx.driver.evaluate(ctx.tabId, `(() => { const r = ${deepQ("tp-yt-paper-radio-button[name=VIDEO_MADE_FOR_KIDS_NOT_MFK]")}; if (r && r.getAttribute('aria-checked') !== 'true') r.click(); return true; })()`);
	await sleep(700);
	await ctx.driver.evaluate(ctx.tabId, `(${deepQ("button[test-id=REVIEW]")})?.click()`);
	const expandBtn = deepQ("#second-container-expand-button");
	if (!await ctx.driver.waitFor(ctx.tabId, `!!(${expandBtn})`, { timeoutMs: 1e4 })) return fieldMissing("schedule", "YouTube Visibility step did not open");
	await sleep(700);
	const trigger = deepQ("#datepicker-trigger");
	if (!await ctx.driver.evaluate(ctx.tabId, `!!(${trigger})`)) await ctx.driver.evaluate(ctx.tabId, `(${expandBtn})?.click()`);
	if (!await ctx.driver.waitFor(ctx.tabId, `!!(${trigger})`, { timeoutMs: 5e3 })) return fieldMissing("schedule", "YouTube scheduler did not expand");
	const dateText = `${s.y}年${s.m}月${s.d}日`;
	if (await ctx.driver.evaluate(ctx.tabId, `((${trigger})?.innerText || '').trim()`) !== dateText) {
		await ctx.driver.evaluate(ctx.tabId, `(${trigger})?.click()`);
		await sleep(900);
		const dateInput = `${deepQAll("ytcp-date-picker input, tp-yt-paper-dialog input")}.find((i) => i.getClientRects().length > 0 && /年/.test(i.value)) || null`;
		await ctx.driver.evaluate(ctx.tabId, `(() => { const i = ${dateInput}; if (i) { i.focus(); i.select(); } return true; })()`);
		await ctx.driver.insertText(ctx.tabId, dateText);
		await sleep(300);
		await ctx.driver.pressKey(ctx.tabId, "Enter");
		await sleep(500);
		await ctx.driver.pressKey(ctx.tabId, "Escape");
		await sleep(350);
	}
	const timeInput = deepQ("ytcp-visibility-scheduler input, ytcp-datetime-picker input");
	await ctx.driver.evaluate(ctx.tabId, `(() => { const i = ${timeInput}; if (i) { i.focus(); i.select(); } return true; })()`);
	await ctx.driver.insertText(ctx.tabId, s.hm);
	await sleep(300);
	await ctx.driver.pressKey(ctx.tabId, "Enter");
	await sleep(500);
	const got = await ctx.driver.evaluate(ctx.tabId, `(((${trigger})?.innerText || '').trim() + ' ' + ((${timeInput})?.value || '').trim()).trim()`);
	return got === `${dateText} ${s.hm}` ? fieldOk("schedule", got) : fieldMismatch("schedule", `${dateText} ${s.hm}`, got || "unset");
}
async function fillStudioTags(ctx, rawTags) {
	const tags = rawTags.slice(0, 15).map((raw) => sanitizeYoutubeText(raw.replace(/^#+/u, "").trim())).filter(Boolean);
	if (tags.length === 0) return null;
	await ctx.driver.evaluate(ctx.tabId, `(() => { const b = ${deepQ("#toggle-button")}; if (b && !(${TAG_INPUT})) b.click(); return true; })()`);
	if (!await ctx.driver.waitFor(ctx.tabId, `!!(${TAG_INPUT})`, { timeoutMs: 8e3 })) return null;
	await ctx.driver.evaluate(ctx.tabId, `(${TAG_INPUT})?.focus()`);
	await runSequential(tags, async (clean) => {
		await ctx.driver.insertText(ctx.tabId, clean);
		await sleep(180);
		await ctx.driver.pressKey(ctx.tabId, "Enter");
		await sleep(250);
	});
	return fieldOk("tags", `${tags.length} tags`);
}
async function fillStudioVideoFields(ctx) {
	const { payload } = ctx.job;
	const thumb = ctx.job.assets.find((a) => a.mimeType.startsWith("image/"));
	const safeTitle = sliceCodePoints(sanitizeYoutubeText(payload.title), 100);
	const tagsLine = payload.tags.length > 0 ? `\n\n${payload.tags.map((t) => `#${t}`).join(" ")}` : "";
	const safeDesc = sliceCodePoints(sanitizeYoutubeText(`${payload.plainText.trim()}${tagsLine}`), 5e3);
	const results = [await fillProseText(ctx, {
		field: "title",
		elemExpr: STUDIO_BOX(0),
		text: safeTitle,
		clearFirst: true,
		directNewlines: true
	}), await fillProseText(ctx, {
		field: "body",
		elemExpr: STUDIO_BOX(1),
		text: safeDesc,
		clearFirst: true,
		directNewlines: true
	})];
	if (thumb?.localPath) {
		const thumbInput = `${deepQAll("input[type=file]")}.find((i) => /image/.test(i.accept)) || null`;
		if (await ctx.driver.evaluate(ctx.tabId, `!!(${thumbInput})`)) {
			await ctx.driver.setFiles(ctx.tabId, thumbInput, [thumb.localPath]);
			await sleep(2500);
			results.push(fieldOk("cover", thumb.fileName));
		}
	}
	const tagDiag = await fillStudioTags(ctx, payload.tags);
	if (tagDiag) results.push(tagDiag);
	if (payload.scheduledAt) results.push(await applySchedule(ctx, payload.scheduledAt));
	return results;
}
async function fillCommunityPostFields(ctx) {
	const { payload } = ctx.job;
	const firstImg = ctx.job.assets.find((a) => a.mimeType.startsWith("image/"));
	const placeholder = deepQ("#commentbox-placeholder");
	if (await ctx.driver.evaluate(ctx.tabId, `!!(${placeholder})`)) {
		await ctx.driver.click(ctx.tabId, placeholder);
		await sleep(350);
	}
	const results = [await fillProseText(ctx, {
		field: "body",
		elemExpr: deepQAny(["ytd-backstage-post-dialog-renderer #contenteditable-root[contenteditable='true']", "#contenteditable-root[contenteditable='true']"]),
		text: sanitizeYoutubeText(payload.title ? `${payload.title}\n\n${payload.plainText}` : payload.plainText)
	})];
	if (firstImg?.localPath) {
		const addBtn = deepQAny(["button[aria-label=\"添加图片\"]", "button[aria-label=\"Add image\"]"]);
		await ctx.driver.click(ctx.tabId, addBtn);
		await sleep(300);
		const imgInput = deepQ("input[type=file][accept*=image]");
		if (await ctx.driver.waitFor(ctx.tabId, `!!(${imgInput})`, { timeoutMs: 5e3 })) {
			await ctx.driver.setFiles(ctx.tabId, imgInput, [firstImg.localPath]);
			results.push(fieldOk("images", firstImg.fileName));
		}
	}
	return results;
}
var youtubeAdapter = {
	id: "youtube",
	displayName: "YouTube",
	composeUrl: () => "https://www.youtube.com/upload",
	loginCheck: {
		urlPatterns: [/accounts\.google\.com/iu],
		domExpr: `!!document.querySelector('input[type="email"], form[action*="signin"]')`
	},
	readyExpr: (job) => hasVideo(job) ? `!!(${deepQ("input[type=file][name=Filedata]")})` : `!!(${deepQAny([
		"#create-icon",
		"#commentbox-placeholder",
		"#contenteditable-root[contenteditable='true']"
	])})`,
	async uploadInitialMedia(ctx) {
		if (!hasVideo(ctx.job)) return [];
		const video = ctx.job.assets.find((a) => a.mimeType.startsWith("video/"));
		await ctx.driver.setFiles(ctx.tabId, deepQ("input[type=file][name=Filedata]"), [video.localPath]);
		if (!await ctx.driver.waitFor(ctx.tabId, `${deepQAll("#textbox[contenteditable]")}.length >= 2`, { timeoutMs: 3e4 })) return [fieldMissing("video", "YouTube details form did not appear")];
		await sleep(1500);
		return [fieldOk("video", video.fileName)];
	},
	fillFields: (ctx) => hasVideo(ctx.job) ? fillStudioVideoFields(ctx) : fillCommunityPostFields(ctx),
	uploadDoneExpr: `(() => {
    const p = document.querySelector('ytcp-video-upload-progress');
    const t = (p && p.offsetParent ? p.innerText : '') || (document.querySelector('ytcp-multi-progress-monitor')?.innerText || '');
    return /上传完毕|Upload complete|处理|Processing|检查完毕|Checks complete/.test(t) && !/正在上传|Uploading/.test(t);
  })()`,
	publishButtonExpr: deepQAny([
		"ytcp-uploads-dialog #done-button",
		"ytcp-uploads-dialog #next-button",
		"#submit-button button"
	])
};
// browser-extensions/knovum-publish/src/adapters/platforms/zhihu.ts
var TITLE = qAny([".WriteIndex-titleInput textarea", "textarea[placeholder*=\"请输入标题\"]"]);
var BODY = qAny([
	".public-DraftEditor-content[contenteditable='true']",
	".ProseMirror[contenteditable='true']",
	"[contenteditable='true']"
]);
// browser-extensions/knovum-publish/src/adapters/registry.ts
var ALL_PLATFORM_ADAPTERS = [
	wechatOfficialAdapter,
	xiaohongshuAdapter,
	{
		id: "zhihu",
		displayName: "Zhihu",
		composeUrl: () => "https://zhuanlan.zhihu.com/write",
		loginCheck: {
			urlPatterns: [/\/signin/iu],
			domExpr: `!!document.querySelector('.SignFlow, .Login-content')`
		},
		readyExpr: () => `!!(${TITLE}) && !!(${BODY})`,
		async fillFields(ctx) {
			const results = [];
			const { payload } = ctx.job;
			results.push(await fillControlledField(ctx, {
				field: "title",
				elemExpr: TITLE,
				value: payload.title,
				maxLength: 100
			}));
			const cdn = await resolveInlineImagesToCdn(ctx, "zhihu", payload.bodyHtml);
			results.push(await fillRichHtml(ctx, {
				field: "body",
				elemExpr: BODY,
				html: cdn.html,
				plainText: payload.plainText
			}));
			const cover = ctx.job.assets.find((a) => a.mimeType.startsWith("image/") && a.localPath);
			if (cover) {
				const coverInput = qAny([".WriteCoverV2-uploadInput", "input[type=\"file\"][accept*=\"image\"]"]);
				if (await ctx.driver.evaluate(ctx.tabId, `!!(${coverInput})`)) {
					await ctx.driver.setFiles(ctx.tabId, coverInput, [cover.localPath]);
					results.push(fieldOk("cover", cover.fileName));
				}
			}
			return results;
		},
		publishButtonExpr: qAny([".PublishPanel-triggerButton", "button.Button--primary"])
	},
	juejinAdapter,
	csdnAdapter,
	bilibiliAdapter,
	douyinAdapter,
	wechatChannelsAdapter,
	xAdapter,
	linkedinAdapter,
	redditAdapter,
	youtubeAdapter,
	instagramAdapter
];
var ADAPTER_MAP = new Map(ALL_PLATFORM_ADAPTERS.map((adapter) => [adapter.id, adapter]));
function getPlatformAdapterV2(id) {
	return ADAPTER_MAP.get(id);
}
// browser-extensions/knovum-publish/src/drivers/cdp-primitives.ts
var NAMED_KEY_SPECS = {
	Enter: {
		code: "Enter",
		vk: 13,
		text: "\r"
	},
	Tab: {
		code: "Tab",
		vk: 9
	},
	Escape: {
		code: "Escape",
		vk: 27
	},
	Backspace: {
		code: "Backspace",
		vk: 8
	}
};
/**
* Single-source CDP primitive layer shared by both MV3 Extension (`chrome.debugger`)
* and Managed Chrome CDP (`WebSocket`). Every interaction runs controller-side with `isTrusted: true`.
*/
function createCdpDriver(transport) {
	async function evaluate(tabId, expression, opts) {
		const reply = await transport.send(tabId, "Runtime.evaluate", {
			expression,
			returnByValue: true,
			awaitPromise: true,
			userGesture: opts?.userGesture ?? true
		});
		if (reply.exceptionDetails) throw new Error(reply.exceptionDetails.exception?.description || reply.exceptionDetails.text || "CDP evaluation failed");
		return reply.result?.value;
	}
	function waitFor(tabId, expression, opts) {
		return pollUntil(async () => {
			try {
				return await evaluate(tabId, expression, { userGesture: false }) || null;
			} catch {
				return null;
			}
		}, {
			timeoutMs: opts?.timeoutMs ?? 2e4,
			intervalMs: opts?.intervalMs ?? 500
		});
	}
	async function setFiles(tabId, elemExpr, localPaths) {
		if (localPaths.length === 0) return;
		const objectId = (await transport.send(tabId, "Runtime.evaluate", { expression: elemExpr })).result?.objectId;
		if (!objectId) throw new Error(`File input element not found for expression: ${elemExpr.slice(0, 80)}`);
		await transport.send(tabId, "DOM.setFileInputFiles", {
			objectId,
			files: [...localPaths]
		});
	}
	async function insertText(tabId, text) {
		if (!text) return;
		await transport.send(tabId, "Input.insertText", { text });
	}
	async function pressKey(tabId, key, modifiers = 0) {
		const spec = NAMED_KEY_SPECS[key];
		const base = {
			key,
			code: spec.code,
			modifiers,
			windowsVirtualKeyCode: spec.vk,
			nativeVirtualKeyCode: spec.vk
		};
		await transport.send(tabId, "Input.dispatchKeyEvent", {
			type: "rawKeyDown",
			...base,
			...spec.text ? { text: spec.text } : {}
		});
		if (key === "Enter") await transport.send(tabId, "Input.dispatchKeyEvent", {
			type: "char",
			...base,
			text: "\r"
		});
		await transport.send(tabId, "Input.dispatchKeyEvent", {
			type: "keyUp",
			...base
		});
	}
	function typeLines(tabId, text, opts) {
		const delayMs = opts?.delayMs ?? 45;
		const lines = text.replace(/\r\n/gu, "\n").split("\n");
		return runSequential(lines, async (line, index) => {
			if (line) await insertText(tabId, line);
			if (index < lines.length - 1) await pressKey(tabId, "Enter");
			if (delayMs > 0) await sleep(delayMs);
		});
	}
	function typeDigits(tabId, digits) {
		return runSequential([...digits].filter((ch) => ch >= "0" && ch <= "9"), async (ch) => {
			const vk = 48 + Number(ch);
			const base = {
				key: ch,
				code: `Digit${ch}`,
				windowsVirtualKeyCode: vk,
				nativeVirtualKeyCode: vk
			};
			await transport.send(tabId, "Input.dispatchKeyEvent", {
				type: "keyDown",
				...base,
				text: ch
			});
			await transport.send(tabId, "Input.dispatchKeyEvent", {
				type: "keyUp",
				...base
			});
			await sleep(110);
		});
	}
	async function dispatchEditCommand(tabId, command) {
		if (command === "delete") {
			await pressKey(tabId, "Backspace");
			return;
		}
		const modifiers = transport.isMac ? 4 : 2;
		const key = command === "selectAll" ? "a" : "v";
		const code = command === "selectAll" ? "KeyA" : "KeyV";
		const vk = command === "selectAll" ? 65 : 86;
		const base = {
			modifiers,
			key,
			code,
			windowsVirtualKeyCode: vk,
			nativeVirtualKeyCode: vk
		};
		await transport.send(tabId, "Input.dispatchKeyEvent", {
			type: "rawKeyDown",
			...base,
			commands: [command]
		});
		await transport.send(tabId, "Input.dispatchKeyEvent", {
			type: "keyUp",
			...base
		});
	}
	async function rectOf(tabId, elemExpr) {
		return evaluate(tabId, `(() => {
        const el = ${elemExpr};
        if (!el) return null;
        if (typeof el.scrollIntoView === "function") el.scrollIntoView({ block: "center" });
        const r = el.getBoundingClientRect();
        if (!r || r.width <= 0 || r.height <= 0) return null;
        return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
      })()`, { userGesture: false });
	}
	async function hover(tabId, elemExpr) {
		const pt = await rectOf(tabId, elemExpr);
		if (!pt) return false;
		await transport.send(tabId, "Input.dispatchMouseEvent", {
			type: "mouseMoved",
			x: pt.x,
			y: pt.y,
			button: "none"
		});
		return true;
	}
	async function click(tabId, elemExpr) {
		const pt = await rectOf(tabId, elemExpr);
		if (!pt) return false;
		await transport.send(tabId, "Input.dispatchMouseEvent", {
			type: "mouseMoved",
			x: pt.x,
			y: pt.y,
			button: "none"
		});
		await transport.send(tabId, "Input.dispatchMouseEvent", {
			type: "mousePressed",
			x: pt.x,
			y: pt.y,
			button: "left",
			clickCount: 1
		});
		await transport.send(tabId, "Input.dispatchMouseEvent", {
			type: "mouseReleased",
			x: pt.x,
			y: pt.y,
			button: "left",
			clickCount: 1
		});
		return true;
	}
	function fireMouseSeq(tabId, elemExpr) {
		return evaluate(tabId, `(() => {
        const el = ${elemExpr};
        if (!el) return false;
        for (const t of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
          el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window }));
        }
        return true;
      })()`);
	}
	async function captureScreenshot(tabId) {
		try {
			return (await transport.send(tabId, "Page.captureScreenshot", {
				format: "jpeg",
				quality: 68
			})).data ?? null;
		} catch {
			return null;
		}
	}
	return {
		createTab: (url, opts) => transport.createTab(url, opts),
		getTab: (tabId) => transport.getTab(tabId),
		navigate: (tabId, url) => transport.navigate(tabId, url),
		activateTab: (tabId) => transport.activateTab(tabId),
		withFocus: (tabId, fn) => transport.withFocus(tabId, fn),
		closeTab: (tabId) => transport.closeTab(tabId),
		evaluate,
		waitFor,
		setFiles,
		insertText,
		typeLines,
		pressKey,
		typeDigits,
		dispatchEditCommand,
		click,
		hover,
		fireMouseSeq,
		writeHostClipboard: (html, plainText) => transport.writeHostClipboard(html, plainText),
		restoreHostClipboard: () => transport.restoreHostClipboard(),
		captureScreenshot,
		detach: (tabId) => transport.detach(tabId)
	};
}
// browser-extensions/knovum-publish/src/drivers/chrome-launcher.ts
function defaultChromeBinary() {
	if (process.platform === "darwin") return "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
	if (process.platform === "win32") return [
		process.env.ProgramFiles,
		process.env["ProgramFiles(x86)"],
		process.env.LOCALAPPDATA
	].filter(Boolean).map((dir) => path.join(dir, "Google", "Chrome", "Application", "chrome.exe")).find((candidate) => fs.existsSync(candidate)) ?? "chrome.exe";
	return "/usr/bin/google-chrome";
}
async function fetchCdpVersion(port) {
	const res = await fetch(`http://127.0.0.1:${port}/json/version`, {
		signal: AbortSignal.timeout(2e3),
		redirect: "error"
	});
	if (!res.ok) throw new Error(`Chrome CDP port ${port} unavailable`);
	return await res.json();
}
function validateLoopbackWsUrl(rawUrl, port) {
	const endpoint = new URL(rawUrl);
	const isLoopback = [
		"127.0.0.1",
		"localhost",
		"[::1]"
	].includes(endpoint.hostname);
	if (endpoint.protocol !== "ws:" || !isLoopback || Number(endpoint.port) !== port) throw new Error("Refusing non-loopback Chrome CDP endpoint");
	return endpoint;
}
async function ensureChromeProcess(chromeBin, profileDir, port) {
	try {
		await fetchCdpVersion(port);
		return;
	} catch {
		fs.mkdirSync(profileDir, { recursive: true });
		let spawnErr = null;
		const proc = spawn(chromeBin, [
			`--user-data-dir=${profileDir}`,
			`--remote-debugging-port=${port}`,
			"--remote-debugging-address=127.0.0.1",
			"--no-first-run",
			"--no-default-browser-check",
			"--disable-backgrounding-occluded-windows",
			"--disable-renderer-backgrounding",
			"--disable-background-timer-throttling",
			"--window-size=1440,960"
		], {
			detached: true,
			stdio: "ignore"
		});
		proc.on("error", (err) => {
			spawnErr = err;
		});
		proc.unref();
		if (!await pollUntil(async () => {
			if (spawnErr) throw new Error(`Failed to launch Chrome: ${spawnErr.message}`);
			try {
				await fetchCdpVersion(port);
				return true;
			} catch {
				return null;
			}
		}, {
			timeoutMs: 15e3,
			intervalMs: 500
		})) throw new Error(`Chrome CDP port ${port} did not become ready`);
	}
}
// browser-extensions/knovum-publish/src/drivers/node-cdp-driver.ts
/**
* Direct loopback WebSocket CDP driver inspired by `mdldm-maitian/src/chrome-shim.mjs`.
* Zero external dependencies (uses Node 22 native `WebSocket` and `fetch`).
*/
function createNodeCdpDriver(options = {}) {
	const port = options.port ?? (Number(process.env.KNOVUM_CDP_PORT) || 9333);
	const profileDir = options.profileDir ?? process.env.KNOVUM_CHROME_PROFILE ?? path.join(os.homedir(), ".knovum", "publish-chrome-profile");
	const chromeBin = options.chromeBin ?? process.env.KNOVUM_CHROME_BIN ?? defaultChromeBinary();
	let ws = null;
	let connecting = null;
	let seq = 0;
	let nextTab = 1e3;
	const waiting = /* @__PURE__ */ new Map();
	const tabs = /* @__PURE__ */ new Map();
	const byTarget = /* @__PURE__ */ new Map();
	function rejectAllPending(reason) {
		for (const pending of waiting.values()) {
			clearTimeout(pending.timer);
			pending.reject(new Error(reason));
		}
		waiting.clear();
		tabs.clear();
		byTarget.clear();
	}
	function raw(method, params = {}, sessionId) {
		return new Promise((resolve, reject) => {
			if (!ws || ws.readyState !== 1) return void reject(/* @__PURE__ */ new Error("Chrome CDP WebSocket is not connected"));
			const id = ++seq;
			const timer = setTimeout(() => {
				if (!waiting.delete(id)) return;
				reject(/* @__PURE__ */ new Error(`CDP ${method} timed out`));
			}, 12e4);
			if (typeof timer.unref === "function") timer.unref();
			waiting.set(id, {
				resolve,
				reject,
				timer
			});
			try {
				ws.send(JSON.stringify({
					id,
					method,
					params,
					...sessionId ? { sessionId } : {}
				}));
			} catch (err) {
				clearTimeout(timer);
				waiting.delete(id);
				reject(err instanceof Error ? err : new Error(String(err)));
			}
		});
	}
	function settlePendingReply(msg) {
		if (!msg.id) return false;
		const pending = waiting.get(msg.id);
		if (!pending) return false;
		waiting.delete(msg.id);
		clearTimeout(pending.timer);
		if (msg.error) pending.reject(new Error(msg.error.message || "CDP error"));
		else pending.resolve(msg.result);
		return true;
	}
	function handleWireMessage(msg) {
		if (settlePendingReply(msg)) return;
		if (msg.method === "Page.javascriptDialogOpening" && msg.sessionId) {
			raw("Page.handleJavaScriptDialog", { accept: true }, msg.sessionId).catch(() => void 0);
			return;
		}
		if (msg.method === "Target.targetDestroyed" && msg.params?.targetId) {
			const tabId = byTarget.get(msg.params.targetId);
			if (tabId) tabs.delete(tabId);
			byTarget.delete(msg.params.targetId);
		}
	}
	async function connect() {
		if (ws && ws.readyState === 1) return;
		if (connecting) return connecting;
		connecting = (async () => {
			await ensureChromeProcess(chromeBin, profileDir, port);
			const { webSocketDebuggerUrl } = await fetchCdpVersion(port);
			const socket = new WebSocket(validateLoopbackWsUrl(webSocketDebuggerUrl, port));
			await new Promise((resolve, reject) => {
				socket.addEventListener("open", () => resolve(), { once: true });
				socket.addEventListener("error", () => reject(/* @__PURE__ */ new Error(`Failed to connect to Chrome CDP on port ${port}`)), { once: true });
			});
			ws = socket;
			socket.addEventListener("message", (event) => handleWireMessage(JSON.parse(String(event.data))));
			socket.addEventListener("close", () => {
				ws = null;
				rejectAllPending("Chrome CDP connection closed");
			});
			await raw("Target.setDiscoverTargets", { discover: true });
		})().finally(() => {
			connecting = null;
		});
		return connecting;
	}
	async function ensureSession(tabId) {
		await connect();
		const slot = tabs.get(tabId);
		if (!slot) throw new Error(`Unknown CDP tab ${tabId}`);
		if (!slot.sessionId) {
			slot.sessionId = (await raw("Target.attachToTarget", {
				targetId: slot.targetId,
				flatten: true
			})).sessionId;
			await raw("Page.enable", {}, slot.sessionId).catch(() => void 0);
			await raw("Emulation.setFocusEmulationEnabled", { enabled: true }, slot.sessionId).catch(() => void 0);
		}
		return slot.sessionId;
	}
	const transport = {
		isMac: process.platform === "darwin",
		async send(tabId, method, params = {}) {
			return raw(method, params, await ensureSession(tabId));
		},
		async createTab(url, tabOpts) {
			await connect();
			const { targetId } = await raw("Target.createTarget", {
				url: url || "about:blank",
				background: !(tabOpts?.active ?? true)
			});
			const id = String(nextTab++);
			tabs.set(id, { targetId });
			byTarget.set(targetId, id);
			return id;
		},
		async getTab(tabId) {
			await connect();
			const slot = tabs.get(tabId);
			if (!slot) return null;
			const { targetInfo } = await raw("Target.getTargetInfo", { targetId: slot.targetId });
			return {
				id: tabId,
				url: targetInfo.url,
				title: targetInfo.title
			};
		},
		async navigate(tabId, url) {
			await raw("Page.navigate", { url }, await ensureSession(tabId));
		},
		async activateTab(tabId) {
			await connect();
			const slot = tabs.get(tabId);
			if (slot) await raw("Target.activateTarget", { targetId: slot.targetId });
		},
		async withFocus(tabId, fn) {
			await transport.activateTab(tabId);
			await sleep(750);
			return fn();
		},
		async closeTab(tabId) {
			await connect();
			const slot = tabs.get(tabId);
			if (!slot) return;
			await raw("Target.closeTarget", { targetId: slot.targetId }).catch(() => void 0);
			tabs.delete(tabId);
			byTarget.delete(slot.targetId);
		},
		writeHostClipboard: options.writeHostClipboard ?? (async () => false),
		restoreHostClipboard: options.restoreHostClipboard ?? (async () => void 0),
		async detach(tabId) {
			const slot = tabs.get(tabId);
			if (!slot?.sessionId) return;
			await raw("Target.detachFromTarget", { sessionId: slot.sessionId }).catch(() => void 0);
			delete slot.sessionId;
		}
	};
	return {
		...createCdpDriver(transport),
		close() {
			const active = ws;
			ws = null;
			active?.close();
			rejectAllPending("Chrome CDP driver closed");
		}
	};
}
// browser-extensions/knovum-publish/src/engine/runner.ts
async function isLoginWall(ctx, adapter, url) {
	if (adapter.loginCheck.urlPatterns.some((re) => re.test(url))) return true;
	if (!adapter.loginCheck.domExpr) return false;
	return Boolean(await ctx.driver.evaluate(ctx.tabId, adapter.loginCheck.domExpr).catch(() => false));
}
async function probeAdapterPreflight(ctx, adapter, timeoutMs = 35e3) {
	let lastUrl = "";
	return await pollUntil(async () => {
		const tab = await ctx.driver.getTab(ctx.tabId);
		if (!tab) return {
			state: "selector_changed",
			url: lastUrl,
			reason: "Tab was closed"
		};
		lastUrl = tab.url;
		if (await isLoginWall(ctx, adapter, lastUrl)) return {
			state: "not_logged_in",
			url: lastUrl,
			reason: `${adapter.displayName} requires sign-in`
		};
		if (adapter.resolveRedirect) {
			const nextUrl = await adapter.resolveRedirect(ctx, lastUrl).catch(() => null);
			if (nextUrl && nextUrl !== lastUrl) return {
				state: "redirect",
				url: lastUrl,
				redirectUrl: nextUrl
			};
		}
		return await ctx.driver.evaluate(ctx.tabId, adapter.readyExpr(ctx.job), { userGesture: false }).catch(() => false) ? {
			state: "ready",
			url: lastUrl
		} : null;
	}, {
		timeoutMs,
		intervalMs: 800
	}) ?? {
		state: "selector_changed",
		url: lastUrl,
		reason: `${adapter.displayName} editor did not become ready within ${Math.round(timeoutMs / 1e3)}s`
	};
}
async function waitUntilLoginClears(ctx, adapter, timeoutMs) {
	return await pollUntil(async () => {
		const tab = await ctx.driver.getTab(ctx.tabId);
		if (!tab) return false;
		if (await isLoginWall(ctx, adapter, tab.url)) return null;
		const ready = await ctx.driver.evaluate(ctx.tabId, adapter.readyExpr(ctx.job), { userGesture: false }).catch(() => false);
		const redirect = adapter.resolveRedirect ? await adapter.resolveRedirect(ctx, tab.url).catch(() => null) : null;
		return ready || redirect ? true : null;
	}, {
		timeoutMs,
		intervalMs: 1500
	}) === true;
}
async function awaitMediaUpload(ctx, adapter, doneExpr, timeoutMs) {
	let lastProgress = "";
	return await pollUntil(async () => {
		if (await ctx.driver.evaluate(ctx.tabId, doneExpr, { userGesture: false }).catch(() => false)) return true;
		if (adapter.uploadProgressExpr) {
			const prog = await ctx.driver.evaluate(ctx.tabId, adapter.uploadProgressExpr, { userGesture: false }).catch(() => "");
			if (prog && prog !== lastProgress) {
				lastProgress = prog;
				await ctx.report({
					status: "awaiting_upload",
					stepMessage: `${adapter.displayName}: ${prog}`
				});
			}
		}
		return null;
	}, {
		timeoutMs,
		intervalMs: 5e3
	}) === true;
}
async function waitForUserLogin(ctx, opts) {
	const { adapter, driver, report } = opts;
	await driver.activateTab(ctx.tabId);
	await report({
		status: "waiting_login",
		failureCategory: "not_logged_in",
		stepMessage: `Sign in to ${adapter.displayName}; Knovum will continue automatically once logged in.`
	});
	if (!await waitUntilLoginClears(ctx, adapter, opts.loginTimeoutMs ?? 18e4)) return {
		status: "failed",
		failureCategory: "not_logged_in",
		errorMessage: `Timed out waiting for ${adapter.displayName} sign-in`,
		stepMessage: `Sign-in timed out for ${adapter.displayName}.`
	};
	return probeAdapterPreflight(ctx, adapter, 3e4);
}
async function ensureEditorReady(ctx, opts) {
	const { adapter, driver, report } = opts;
	await report({
		status: "preflight",
		stepMessage: `Checking ${adapter.displayName} session and editor…`
	});
	let probe = await probeAdapterPreflight(ctx, adapter, opts.readyTimeoutMs ?? 35e3);
	if (probe.state === "not_logged_in") {
		const afterLogin = await waitForUserLogin(ctx, opts);
		if ("status" in afterLogin) return afterLogin;
		probe = afterLogin;
	}
	if (probe.state === "redirect" && probe.redirectUrl) {
		await report({
			status: "opening_browser",
			stepMessage: `Navigating to ${adapter.displayName} editor…`
		});
		await driver.navigate(ctx.tabId, probe.redirectUrl);
		probe = await probeAdapterPreflight(ctx, adapter, 35e3);
	}
	if (probe.state === "ready") return null;
	return {
		status: "failed",
		failureCategory: probe.state === "not_logged_in" ? "not_logged_in" : "selector_changed",
		errorMessage: probe.reason ?? `${adapter.displayName} editor selector not found`,
		stepMessage: probe.reason ?? `${adapter.displayName} page layout may have changed.`
	};
}
async function executeFillStages(ctx, opts) {
	const { adapter, driver, report } = opts;
	const diagnostics = [];
	if (adapter.uploadInitialMedia) {
		await report({
			status: "uploading_assets",
			stepMessage: `Uploading media to ${adapter.displayName}…`
		});
		diagnostics.push(...await adapter.uploadInitialMedia(ctx));
	}
	await report({
		status: "filling_content",
		stepMessage: `Filling ${adapter.displayName} fields…`
	});
	diagnostics.push(...await adapter.fillFields(ctx));
	const doneExpr = typeof adapter.uploadDoneExpr === "function" ? adapter.uploadDoneExpr(ctx.job) : adapter.uploadDoneExpr;
	if (doneExpr && adapter.afterUpload) {
		await report({
			status: "awaiting_upload",
			stepMessage: `Waiting for ${adapter.displayName} upload…`
		});
		if (await awaitMediaUpload(ctx, adapter, doneExpr, opts.uploadTimeoutMs ?? 36e5)) {
			const extra = await adapter.afterUpload(ctx).catch(() => driver.withFocus(ctx.tabId, () => adapter.afterUpload(ctx)));
			diagnostics.push(...extra);
		}
	}
	return diagnostics;
}
function summarizeRunResult(displayName, diagnostics, screenshotBase64) {
	const problems = diagnostics.filter((d) => d.status === "missing" || d.status === "mismatch");
	const verified = diagnostics.filter((d) => d.status === "verified").length;
	const status = problems.length === 0 && verified > 0 ? "ready_to_publish" : "partial_filled";
	const stepMessage = status === "ready_to_publish" ? `${displayName}: verified ${verified} field(s) — review and click Publish.` : `${displayName}: ${problems.map((p) => `${p.field}(${p.status})`).join(", ")} need review.`;
	return {
		status,
		...problems.length > 0 ? { failureCategory: "editor_rejected" } : {},
		diagnostics,
		screenshotBase64,
		stepMessage
	};
}
async function runPublishAdapterV2(opts) {
	const { driver, adapter, job, report } = opts;
	await report({
		status: "opening_browser",
		stepMessage: `Opening ${adapter.displayName}…`
	});
	let tabId = null;
	try {
		tabId = opts.existingTabId ?? await driver.createTab(adapter.composeUrl(job), { active: true });
		const ctx = {
			driver,
			tabId,
			job,
			readAssetBase64: opts.readAssetBase64,
			report
		};
		const preflightFailure = await ensureEditorReady(ctx, opts);
		if (preflightFailure) {
			await report(preflightFailure);
			return preflightFailure;
		}
		const diagnostics = await executeFillStages(ctx, opts);
		await report({
			status: "verifying",
			stepMessage: `Verifying filled fields on ${adapter.displayName}…`
		});
		await driver.evaluate(tabId, highlightButtonExpr(adapter.publishButtonExpr)).catch(() => void 0);
		const finalReport = summarizeRunResult(adapter.displayName, diagnostics, await driver.captureScreenshot(tabId));
		await report(finalReport);
		return finalReport;
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		const fail = {
			status: "failed",
			failureCategory: "unknown",
			errorMessage: message,
			stepMessage: `${adapter.displayName}: ${message}`
		};
		await report(fail);
		return fail;
	} finally {
		if (tabId) await driver.detach(tabId).catch(() => void 0);
	}
}
// browser-extensions/knovum-publish/src/metrics/collectors-helpers.ts
async function withBackgroundTab(driver, url, waitMs, fn) {
	const tabId = await driver.createTab(url, { active: false });
	try {
		await sleep(waitMs);
		return await fn(tabId);
	} finally {
		await driver.closeTab(tabId).catch(() => void 0);
	}
}
function isLoginUrl(url) {
	return /(?:login|passport|signin|accounts\.google|\/i\/flow\/login)/iu.test(url);
}
function waitPageReady(driver, tabId, readyExpr, timeoutMs = 12e3) {
	return driver.waitFor(tabId, readyExpr, {
		timeoutMs,
		intervalMs: 500
	});
}
// browser-extensions/knovum-publish/src/metrics/matching.ts
var NUM_WITH_UNIT_RE = /([\d,.]+)\s*([万wW千kK亿mMbB]?)/u;
var EMPTY_METRIC_TOKENS = /* @__PURE__ */ new Set([
	"",
	"-",
	"—",
	"--"
]);
var UNIT_MULTIPLIERS = {
	亿: 1e8,
	万: 1e4,
	w: 1e4,
	m: 1e6,
	b: 1e9,
	千: 1e3,
	k: 1e3
};
var POST_ID_PATTERNS = {
	bilibili: /\/video\/(BV[0-9A-Za-z]+)/iu,
	xiaohongshu: /\/(?:explore|discovery\/item)\/([0-9a-f]{16,32})/iu,
	douyin: /\/video\/(\d+)/u,
	youtube: /(?:youtu\.be\/|v=|\/shorts\/)([A-Za-z0-9_-]{8,16})/u,
	x: /\/status\/(\d+)/u,
	instagram: /\/(?:reel|p)\/([A-Za-z0-9_-]+)/u,
	juejin: /\/post\/(\d+)/u,
	csdn: /\/article\/details\/(\d+)/u,
	zhihu: /\/(?:p|zvideo)\/(\d+)/u
};
function parseMetricNumber(raw) {
	if (typeof raw === "number") return Number.isFinite(raw) ? Math.max(0, Math.round(raw)) : null;
	if (typeof raw !== "string") return null;
	const trimmed = raw.trim();
	if (EMPTY_METRIC_TOKENS.has(trimmed)) return null;
	const match = NUM_WITH_UNIT_RE.exec(trimmed);
	if (!match) return null;
	const base = Number.parseFloat(match[1].replaceAll(",", ""));
	if (!Number.isFinite(base)) return null;
	const mult = UNIT_MULTIPLIERS[(match[2] ?? "").toLowerCase()] ?? 1;
	return Math.round(base * mult);
}
function normalizeTitleForMatch(raw) {
	return raw.normalize("NFKC").toLowerCase().replace(/#[^\s#]+/gu, "").replace(/[\s\p{P}\p{S}]+/gu, "").trim();
}
function extractPlatformPostId(platformId, url) {
	if (!url) return null;
	const pattern = POST_ID_PATTERNS[platformId];
	return pattern ? pattern.exec(url)?.[1] ?? null : null;
}
function titleScore(targetNorm, postNorm) {
	if (!targetNorm || !postNorm) return 0;
	if (targetNorm === postNorm) return 100;
	const shorter = Math.min(targetNorm.length, postNorm.length);
	if (shorter >= 6 && (postNorm.startsWith(targetNorm) || targetNorm.startsWith(postNorm))) return 85;
	if (shorter >= 8 && (postNorm.includes(targetNorm) || targetNorm.includes(postNorm))) return 70;
	return 0;
}
function toCollectedItem(target, post) {
	return {
		recordId: target.recordId,
		externalUrl: post.url ?? target.externalUrl,
		publishedAt: post.publishedAt ?? null,
		views: post.views,
		likes: post.likes,
		comments: post.comments,
		favorites: post.favorites,
		shares: post.shares,
		extra: post.extra ?? {}
	};
}
function findDirectPostIndex(platformId, target, posts) {
	const targetId = extractPlatformPostId(platformId, target.externalUrl);
	return posts.findIndex((post) => {
		if (target.externalUrl && post.url === target.externalUrl) return true;
		if (!targetId) return false;
		const postId = post.postId || extractPlatformPostId(platformId, post.url);
		return Boolean(postId && postId.toLowerCase() === targetId.toLowerCase());
	});
}
function findBestTitleMatchIndex(target, posts, used) {
	const targetNorm = normalizeTitleForMatch(target.title);
	if (!targetNorm) return -1;
	const targetRefTime = target.scheduledAt ?? target.createdAt;
	let bestIdx = -1;
	let bestScore = 0;
	let bestTimeDiff = Number.POSITIVE_INFINITY;
	for (let i = 0; i < posts.length; i++) {
		if (used.has(i)) continue;
		const post = posts[i];
		const score = titleScore(targetNorm, normalizeTitleForMatch(post.title));
		if (score === 0) continue;
		const timeDiff = post.publishedAt ? Math.abs(post.publishedAt - targetRefTime) : 0;
		if (score > bestScore || score === bestScore && timeDiff < bestTimeDiff) {
			bestScore = score;
			bestIdx = i;
			bestTimeDiff = timeDiff;
		}
	}
	return bestIdx;
}
function matchTargetsToPosts(platformId, targets, posts) {
	const results = [];
	const used = /* @__PURE__ */ new Set();
	const unmatched = [];
	for (const target of targets) {
		const idx = findDirectPostIndex(platformId, target, posts);
		if (idx !== -1) {
			used.add(idx);
			results.push(toCollectedItem(target, posts[idx]));
		} else unmatched.push(target);
	}
	for (const target of unmatched) {
		const idx = findBestTitleMatchIndex(target, posts, used);
		if (idx !== -1) {
			used.add(idx);
			results.push(toCollectedItem(target, posts[idx]));
		}
	}
	return results;
}
// browser-extensions/knovum-publish/src/metrics/collectors-china-articles.ts
var juejinCollector = {
	platformId: "juejin",
	async collect(driver) {
		return withBackgroundTab(driver, "https://juejin.cn/creator/content/article/essays", 2500, async (tabId) => {
			const info = await driver.getTab(tabId);
			if (!info || isLoginUrl(info.url)) return { status: "not_logged_in" };
			const raw = await driver.evaluate(tabId, `fetch('https://api.juejin.cn/content_api/v1/article/query_list', {
          method: 'POST',
          credentials: 'include',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ sort_type: 2, page_no: 1, page_size: 40 })
        }).then(r => r.ok ? r.json() : null).catch(() => null)`);
			if (!raw || raw.err_no !== void 0 && raw.err_no !== 0) return { status: "not_logged_in" };
			return {
				status: "ok",
				posts: (raw.data ?? []).map((entry) => {
					const ai = entry.article_info ?? {};
					const id = entry.article_id || String(ai.article_id || "");
					const ctime = Number(ai.ctime || 0);
					return {
						postId: id || null,
						title: String(ai.title || ""),
						url: id ? `https://juejin.cn/post/${id}` : null,
						publishedAt: ctime > 0 ? ctime * 1e3 : null,
						views: parseMetricNumber(ai.view_count),
						likes: parseMetricNumber(ai.digg_count),
						comments: parseMetricNumber(ai.comment_count),
						favorites: parseMetricNumber(ai.collect_count),
						shares: null
					};
				})
			};
		});
	}
};
var csdnCollector = {
	platformId: "csdn",
	async collect(driver) {
		return withBackgroundTab(driver, "https://mp.csdn.net/mp_blog/manage/article", 2500, async (tabId) => {
			const info = await driver.getTab(tabId);
			if (!info || isLoginUrl(info.url)) return { status: "not_logged_in" };
			const raw = await driver.evaluate(tabId, `fetch('https://bizapi.csdn.net/blog/phoenix/console/v1/article/list?page=1&pageSize=40', {
          credentials: 'include'
        }).then(r => r.ok ? r.json() : null).catch(() => null)`);
			if (!raw || raw.code === 401) return { status: "not_logged_in" };
			return {
				status: "ok",
				posts: (raw.data?.list ?? []).map((item) => ({
					postId: String(item.articleId || item.ArticleId || "") || null,
					title: String(item.title || ""),
					url: typeof item.url === "string" && item.url ? item.url : null,
					views: parseMetricNumber(item.viewCount),
					likes: parseMetricNumber(item.diggCount),
					comments: parseMetricNumber(item.commentCount),
					favorites: parseMetricNumber(item.collectCount),
					shares: null
				}))
			};
		});
	}
};
var zhihuCollector = {
	platformId: "zhihu",
	async collect(driver) {
		return withBackgroundTab(driver, "https://www.zhihu.com/creator/manage/creation/article", 2500, async (tabId) => {
			const info = await driver.getTab(tabId);
			if (!info || isLoginUrl(info.url)) return { status: "not_logged_in" };
			const raw = await driver.evaluate(tabId, `fetch('/api/v4/creators/creations/v2/article?limit=30&offset=0&need_co_creation=1', {
          credentials: 'include'
        }).then(r => r.ok ? r.json() : null).catch(() => null)`);
			if (!raw?.data) return { status: "not_logged_in" };
			return {
				status: "ok",
				posts: raw.data.map((row) => {
					const d = row.data ?? {};
					const r = row.reaction ?? {};
					const id = d.id == null ? null : String(d.id);
					return {
						postId: id,
						title: String(d.title || ""),
						url: d.url || (id ? `https://zhuanlan.zhihu.com/p/${id}` : null),
						publishedAt: d.created ? d.created * 1e3 : null,
						views: parseMetricNumber(r.read_count ?? r.play_count),
						likes: parseMetricNumber(r.vote_up_count ?? r.voteup_count),
						comments: parseMetricNumber(r.comment_count),
						favorites: parseMetricNumber(r.collect_count),
						shares: parseMetricNumber(r.share_count)
					};
				})
			};
		});
	}
};
function parseWechatPublishPage(rawPage) {
	const page = JSON.parse(rawPage);
	const posts = [];
	for (const item of page.publish_list ?? []) {
		if (!item.publish_info) continue;
		try {
			const pi = JSON.parse(item.publish_info);
			for (const msg of pi.appmsgex ?? []) posts.push({
				title: msg.title ?? "",
				url: msg.link ?? null,
				publishedAt: msg.create_time ? msg.create_time * 1e3 : null,
				views: parseMetricNumber(msg.read_num),
				likes: parseMetricNumber(msg.like_num),
				comments: parseMetricNumber(msg.comment_num),
				favorites: null,
				shares: null
			});
		} catch {}
	}
	return posts;
}
var wechatOfficialCollector = {
	platformId: "wechat_official",
	async collect(driver) {
		return withBackgroundTab(driver, "https://mp.weixin.qq.com/", 3e3, async (tabId) => {
			const info = await driver.getTab(tabId);
			const token = info ? /[?&]token=(\d+)/u.exec(info.url)?.[1] : null;
			if (!token) return { status: "not_logged_in" };
			const raw = await driver.evaluate(tabId, `fetch('/cgi-bin/appmsgpublish?sub=list&begin=0&count=20&query=&type=101_1&free_publish_type=1&sub_action=list_ex&token=${token}&lang=zh_CN&f=json&ajax=1', {
          credentials: 'include'
        }).then(r => r.ok ? r.json() : null).catch(() => null)`);
			return {
				status: "ok",
				posts: raw?.publish_page ? parseWechatPublishPage(raw.publish_page) : []
			};
		});
	}
};
// browser-extensions/knovum-publish/src/metrics/collectors-china-video.ts
var bilibiliCollector = {
	platformId: "bilibili",
	async collect(driver) {
		return withBackgroundTab(driver, "https://member.bilibili.com/platform/upload-manager/article", 2500, async (tabId) => {
			const info = await driver.getTab(tabId);
			if (!info || isLoginUrl(info.url)) return { status: "not_logged_in" };
			const raw = await driver.evaluate(tabId, `fetch('/x/web/archives?status=is_pubing,pubed,not_pubed&pn=1&ps=50&coop=1', { credentials: 'include' })
            .then(r => r.ok ? r.json() : null).catch(() => null)`);
			if (!raw || raw.code === -101) return { status: "not_logged_in" };
			return {
				status: "ok",
				posts: (raw.data?.arc_audits ?? []).map((row) => {
					const bvid = row.Archive?.bvid ?? null;
					const s = row.stat ?? {};
					return {
						postId: bvid,
						title: row.Archive?.title ?? "",
						url: bvid ? `https://www.bilibili.com/video/${bvid}` : null,
						publishedAt: row.Archive?.pubtime ? row.Archive.pubtime * 1e3 : null,
						views: parseMetricNumber(s.view),
						likes: parseMetricNumber(s.like),
						comments: parseMetricNumber(s.reply),
						favorites: parseMetricNumber(s.favorite),
						shares: parseMetricNumber(s.share),
						extra: {
							coin: parseMetricNumber(s.coin),
							danmaku: parseMetricNumber(s.danmaku)
						}
					};
				})
			};
		});
	}
};
var xiaohongshuCollector = {
	platformId: "xiaohongshu",
	async collect(driver) {
		return withBackgroundTab(driver, "https://creator.xiaohongshu.com/new/note-manager", 3e3, async (tabId) => {
			const info = await driver.getTab(tabId);
			if (!info || isLoginUrl(info.url)) return { status: "not_logged_in" };
			await waitPageReady(driver, tabId, `document.querySelectorAll('.note-card, [class*="note-item"]').length > 0`, 1e4);
			return {
				status: "ok",
				posts: (await driver.evaluate(tabId, `(() => [...document.querySelectorAll('.note-card')].map(card => {
          let id = null;
          try {
            const imp = JSON.parse(card.getAttribute('data-impression') || '{}');
            id = imp.noteTarget?.value?.noteId || null;
          } catch {}
          const title = (card.querySelector('.note-card__title, .title')?.textContent || '').trim();
          const nums = [...card.querySelectorAll('.note-card__stat')].map(el => (el.textContent || '').trim());
          return { id, title, nums };
        }))()`) ?? []).map((item) => ({
					postId: item.id,
					title: item.title,
					url: item.id ? `https://www.xiaohongshu.com/explore/${item.id}` : null,
					views: parseMetricNumber(item.nums[0]),
					comments: parseMetricNumber(item.nums[1]),
					likes: parseMetricNumber(item.nums[2]),
					favorites: parseMetricNumber(item.nums[3]),
					shares: parseMetricNumber(item.nums[4])
				}))
			};
		});
	}
};
var douyinCollector = {
	platformId: "douyin",
	async collect(driver) {
		return withBackgroundTab(driver, "https://creator.douyin.com/creator-micro/content/manage", 3e3, async (tabId) => {
			const info = await driver.getTab(tabId);
			if (!info || isLoginUrl(info.url)) return { status: "not_logged_in" };
			await waitPageReady(driver, tabId, `document.querySelectorAll('[class*="video-card-"]').length > 0`, 1e4);
			return {
				status: "ok",
				posts: (await driver.evaluate(tabId, `(() => {
            const out = [];
            for (const card of document.querySelectorAll('[class*="video-card-"]')) {
              const fk = Object.keys(card).find(k => k.startsWith('__reactFiber'));
              if (!fk) continue;
              let cur = card[fk];
              for (let i = 0; i < 12 && cur; i++, cur = cur.return) {
                const p = cur.memoizedProps;
                if (!p) continue;
                for (const val of Object.values(p)) {
                  if (val && typeof val === 'object' && ('aweme_id' in val || 'item_id' in val)) {
                    out.push({
                      id: String(val.aweme_id || val.item_id || ''),
                      title: String(val.item_title || val.desc || ''),
                      createTime: Number(val.create_time || 0) || null,
                      stat: val.statistics || {},
                    });
                    cur = null;
                    break;
                  }
                }
              }
            }
            return out;
          })()`) ?? []).map((item) => ({
					postId: item.id,
					title: item.title,
					url: item.id ? `https://www.douyin.com/video/${item.id}` : null,
					publishedAt: item.createTime ? item.createTime * 1e3 : null,
					views: parseMetricNumber(item.stat.play_count),
					likes: parseMetricNumber(item.stat.digg_count),
					comments: parseMetricNumber(item.stat.comment_count),
					favorites: parseMetricNumber(item.stat.collect_count),
					shares: parseMetricNumber(item.stat.share_count)
				}))
			};
		});
	}
};
var wechatChannelsCollector = {
	platformId: "wechat_channels",
	async collect(driver) {
		return withBackgroundTab(driver, "https://channels.weixin.qq.com/platform/post/list", 3500, async (tabId) => {
			const info = await driver.getTab(tabId);
			if (!info || isLoginUrl(info.url)) return { status: "not_logged_in" };
			await waitPageReady(driver, tabId, `(() => {
          const w = document.querySelector('wujie-app');
          const root = w && w.shadowRoot ? w.shadowRoot : document;
          return root.querySelectorAll('.post-feed-item').length > 0;
        })()`, 1e4);
			return {
				status: "ok",
				posts: (await driver.evaluate(tabId, `(() => {
          const w = document.querySelector('wujie-app');
          const root = w && w.shadowRoot ? w.shadowRoot : document;
          return [...root.querySelectorAll('.post-feed-item')].map(el => {
            const title = (el.innerText || '').split('\\n').map(s => s.trim()).find(Boolean) || '';
            const rec = { title, views: null, likes: null, comments: null, shares: null, recommend: null };
            for (const item of el.querySelectorAll('.data-item')) {
              const cls = item.innerHTML || '';
              const num = (item.textContent || '').trim();
              if (/eyes/i.test(cls)) rec.views = num;
              else if (/outlined-like|heart/i.test(cls)) rec.likes = num;
              else if (/comment/i.test(cls)) rec.comments = num;
              else if (/share|forward/i.test(cls)) rec.shares = num;
              else if (/thumb/i.test(cls)) rec.recommend = num;
            }
            return rec;
          });
        })()`) ?? []).map((item) => ({
					title: item.title,
					url: null,
					views: parseMetricNumber(item.views),
					likes: parseMetricNumber(item.likes),
					comments: parseMetricNumber(item.comments),
					favorites: null,
					shares: parseMetricNumber(item.shares),
					extra: { recommend: parseMetricNumber(item.recommend) }
				}))
			};
		});
	}
};
// browser-extensions/knovum-publish/src/metrics/collectors-global.ts
var IG_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
function decodeInstagramShortcodeToPk(shortcode) {
	let id = 0n;
	for (const ch of shortcode) {
		const idx = IG_ALPHABET.indexOf(ch);
		if (idx < 0) return null;
		id = id * 64n + BigInt(idx);
	}
	return id.toString();
}
// browser-extensions/knovum-publish/src/metrics/collectors.ts
var COLLECTORS = new Map([
	bilibiliCollector,
	xiaohongshuCollector,
	douyinCollector,
	wechatChannelsCollector,
	{
		platformId: "youtube",
		async collect(driver) {
			return withBackgroundTab(driver, "https://studio.youtube.com/", 3500, async (tabId) => {
				const info = await driver.getTab(tabId);
				if (!info || isLoginUrl(info.url)) return { status: "not_logged_in" };
				const chMatch = /\/channel\/([^/?#]+)/u.exec(info.url);
				if (chMatch) {
					await driver.navigate(tabId, `https://studio.youtube.com/channel/${chMatch[1]}/videos/upload`);
					await sleep(2500);
				}
				await waitPageReady(driver, tabId, `document.querySelectorAll('ytcp-video-row').length > 0`, 1e4);
				return {
					status: "ok",
					posts: (await driver.evaluate(tabId, `(() => [...document.querySelectorAll('ytcp-video-row')].map(row => {
          const a = row.querySelector('a#video-title');
          const href = a?.getAttribute('href') || '';
          const m = /\\/video\\/([^/]+)/.exec(href);
          return {
            id: m ? m[1] : null,
            title: (a?.textContent || '').trim(),
            views: (row.querySelector('.tablecell-views')?.textContent || '').trim(),
            comments: (row.querySelector('.tablecell-comments')?.textContent || '').trim(),
            likes: (row.querySelector('.tablecell-likes')?.textContent || '').trim(),
          };
        }))()`) ?? []).map((item) => ({
						postId: item.id,
						title: item.title,
						url: item.id ? `https://youtu.be/${item.id}` : null,
						views: parseMetricNumber(item.views),
						likes: parseMetricNumber(item.likes),
						comments: parseMetricNumber(item.comments),
						favorites: null,
						shares: null
					}))
				};
			});
		}
	},
	juejinCollector,
	csdnCollector,
	zhihuCollector,
	wechatOfficialCollector,
	{
		platformId: "x",
		async collect(driver, targets) {
			const withUrls = targets.filter((t) => Boolean(extractPlatformPostId("x", t.externalUrl))).slice(0, 12);
			if (withUrls.length === 0) return {
				status: "ok",
				items: [],
				message: "Add a published X post URL to sync metrics"
			};
			const items = [];
			await runSequential(withUrls, async (target) => {
				const url = target.externalUrl;
				const parsed = await withBackgroundTab(driver, url, 3e3, async (tabId) => {
					const info = await driver.getTab(tabId);
					if (!info || isLoginUrl(info.url)) return null;
					await waitPageReady(driver, tabId, `!!document.querySelector('article [role="group"]')`, 8e3);
					return driver.evaluate(tabId, `document.querySelector('article [role="group"][aria-label]')?.getAttribute('aria-label') || null`);
				});
				if (!parsed) return;
				const grab = (re) => parseMetricNumber(re.exec(parsed)?.[1] ?? null);
				items.push({
					recordId: target.recordId,
					externalUrl: url,
					publishedAt: null,
					views: grab(/([\d.,]+[kKmMbB]?)\s*(?:views?|次查看)/iu),
					likes: grab(/([\d.,]+[kKmMbB]?)\s*(?:likes?|个喜欢)/iu),
					comments: grab(/([\d.,]+[kKmMbB]?)\s*(?:repl(?:y|ies)|条回复)/iu),
					favorites: grab(/([\d.,]+[kKmMbB]?)\s*(?:bookmarks?|次书签)/iu),
					shares: grab(/([\d.,]+[kKmMbB]?)\s*(?:reposts?|retweets?|次转帖)/iu),
					extra: {}
				});
			});
			return {
				status: "ok",
				items
			};
		}
	},
	{
		platformId: "instagram",
		async collect(driver, targets) {
			const withUrls = targets.filter((t) => Boolean(extractPlatformPostId("instagram", t.externalUrl))).slice(0, 12);
			if (withUrls.length === 0) return {
				status: "ok",
				items: [],
				message: "Add a published Instagram URL to sync metrics"
			};
			return withBackgroundTab(driver, "https://www.instagram.com/", 2500, async (tabId) => {
				const info = await driver.getTab(tabId);
				if (!info || isLoginUrl(info.url)) return { status: "not_logged_in" };
				const items = [];
				await runSequential(withUrls, async (target) => {
					const sc = extractPlatformPostId("instagram", target.externalUrl);
					const pk = sc ? decodeInstagramShortcodeToPk(sc) : null;
					if (!pk) return;
					const m = (await driver.evaluate(tabId, `fetch('/api/v1/media/${pk}/info/', {
            credentials: 'include',
            headers: { 'X-IG-App-ID': '936619743392459' }
          }).then(r => r.ok ? r.json() : null).catch(() => null)`))?.items?.[0];
					if (!m) return;
					items.push({
						recordId: target.recordId,
						externalUrl: target.externalUrl,
						publishedAt: null,
						views: parseMetricNumber(m.play_count ?? m.view_count),
						likes: parseMetricNumber(m.like_count),
						comments: parseMetricNumber(m.comment_count),
						favorites: null,
						shares: parseMetricNumber(m.reshare_count),
						extra: {}
					});
				});
				return {
					status: "ok",
					items
				};
			});
		}
	}
].map((c) => [c.platformId, c]));
function getMetricsCollector(platformId) {
	return COLLECTORS.get(platformId);
}
// browser-extensions/knovum-publish/src/metrics/runner.ts
function groupTargetsByPlatform(targets) {
	const byPlatform = /* @__PURE__ */ new Map();
	for (const target of targets) {
		const list = byPlatform.get(target.platformId) ?? [];
		list.push(target);
		byPlatform.set(target.platformId, list);
	}
	return byPlatform;
}
function countBackfilledUrls(targets, matched) {
	const byId = new Map(targets.map((t) => [t.recordId, t]));
	let count = 0;
	for (const item of matched) {
		const orig = byId.get(item.recordId);
		if (item.externalUrl && orig && item.externalUrl !== orig.externalUrl) count++;
	}
	return count;
}
function emptyOutcome(platformId, status, message = null) {
	return {
		items: [],
		outcome: {
			platformId,
			status,
			matchedCount: 0,
			backfilledUrls: 0,
			message
		}
	};
}
function finalizeCollectResult(platformId, targets, res) {
	if (res.status !== "ok") return emptyOutcome(platformId, res.status === "not_logged_in" ? "not_logged_in" : "failed", res.message ?? null);
	const matched = res.items ? [...res.items] : matchTargetsToPosts(platformId, targets, res.posts ?? []);
	return {
		items: matched,
		outcome: {
			platformId,
			status: matched.length > 0 ? "synced" : "no_matches",
			matchedCount: matched.length,
			backfilledUrls: countBackfilledUrls(targets, matched),
			message: res.message ?? null
		}
	};
}
async function collectSinglePlatform(driver, platformId, targets) {
	const collector = getMetricsCollector(platformId);
	if (!collector) return emptyOutcome(platformId, "unsupported", "Creator studio analytics sync is not available for this platform");
	try {
		return finalizeCollectResult(platformId, targets, await collector.collect(driver, targets));
	} catch (err) {
		return emptyOutcome(platformId, "failed", err instanceof Error ? err.message : String(err));
	}
}
async function runMetricsSyncV2(options) {
	const { driver, job, report } = options;
	const byPlatform = groupTargetsByPlatform(job.targets);
	const platforms = [...byPlatform.keys()];
	const allItems = [];
	const outcomes = [];
	await report({
		phase: "running",
		stepMessage: `Syncing ${platforms.length} platform(s)...`,
		items: [],
		platformOutcomes: [],
		errorMessage: null
	});
	await runSequential(platforms, async (platformId, idx) => {
		await report({
			phase: "running",
			stepMessage: `Reading ${platformId} (${idx + 1}/${platforms.length})...`,
			items: [],
			platformOutcomes: [...outcomes],
			errorMessage: null
		});
		const { items, outcome } = await collectSinglePlatform(driver, platformId, byPlatform.get(platformId));
		allItems.push(...items);
		outcomes.push(outcome);
	});
	await report({
		phase: "completed",
		stepMessage: `Synced ${allItems.length} record(s) across ${platforms.length} platform(s)`,
		items: allItems,
		platformOutcomes: outcomes,
		errorMessage: null
	});
}
// browser-extensions/knovum-publish/src/cdp-cli.ts
function emitLine(payload) {
	process.stdout.write(`${JSON.stringify(payload)}\n`);
}
function createStdioClipboardBridge() {
	let seq = 0;
	const pending = /* @__PURE__ */ new Map();
	const rl = readline.createInterface({ input: process.stdin });
	rl.on("line", (line) => {
		try {
			const msg = JSON.parse(line);
			if (msg.id && pending.has(msg.id)) {
				const resolve = pending.get(msg.id);
				pending.delete(msg.id);
				resolve(Boolean(msg.ok));
			}
		} catch {}
	});
	function sendAndWait(payload) {
		return new Promise((resolve) => {
			const id = `cb-${++seq}`;
			const timer = setTimeout(() => {
				pending.delete(id);
				resolve(false);
			}, 4e3);
			if (typeof timer.unref === "function") timer.unref();
			pending.set(id, (ok) => {
				clearTimeout(timer);
				resolve(ok);
			});
			emitLine({
				...payload,
				id
			});
		});
	}
	return {
		writeHostClipboard: (html, plainText) => sendAndWait({
			type: "clipboard_write",
			html,
			plain_text: plainText
		}),
		restoreHostClipboard: async () => {
			await sendAndWait({ type: "clipboard_restore" });
		},
		close: () => rl.close()
	};
}
function emitReport(report) {
	emitLine({
		type: "report",
		report: {
			status: report.status,
			failureCategory: report.failureCategory ?? null,
			diagnostics: report.diagnostics ?? [],
			screenshotBase64: report.screenshotBase64 ?? null,
			stepMessage: report.stepMessage ?? null,
			externalUrl: report.externalUrl ?? null,
			errorMessage: report.errorMessage ?? null
		}
	});
}
function emitMetricsReport(report) {
	emitLine({
		type: "metrics_report",
		report
	});
}
async function readLocalAssetBase64(asset) {
	try {
		return fs.readFileSync(asset.localPath).toString("base64");
	} catch {
		return null;
	}
}
async function runCli() {
	const jobFile = process.argv[2];
	if (!jobFile || !fs.existsSync(jobFile)) return;
	const parsed = JSON.parse(fs.readFileSync(jobFile, "utf8"));
	if (parsed.kind === "metrics_sync") {
		const driver = createNodeCdpDriver();
		try {
			await runMetricsSyncV2({
				driver,
				job: parsed,
				report: emitMetricsReport
			});
		} finally {
			driver.close();
		}
		return;
	}
	const job = parsed;
	const adapter = getPlatformAdapterV2(job.platformId);
	if (!adapter) {
		emitReport({
			status: "failed",
			failureCategory: "unknown",
			errorMessage: `No adapter registered for platform ${job.platformId}`
		});
		process.exit(1);
	}
	const clipboard = createStdioClipboardBridge();
	const driver = createNodeCdpDriver({
		writeHostClipboard: clipboard.writeHostClipboard,
		restoreHostClipboard: clipboard.restoreHostClipboard
	});
	try {
		await runPublishAdapterV2({
			driver,
			adapter,
			job,
			readAssetBase64: readLocalAssetBase64,
			report: emitReport
		});
	} finally {
		clipboard.close();
		driver.close();
	}
}
if (process.argv[2] && process.argv[2].endsWith(".json")) runCli().then(() => process.exit(0)).catch((err) => {
	emitReport({
		status: "failed",
		failureCategory: "unknown",
		errorMessage: err instanceof Error ? err.message : String(err)
	});
	process.exit(1);
});
export { ALL_PLATFORM_ADAPTERS, createNodeCdpDriver, getPlatformAdapterV2, probeAdapterPreflight, runMetricsSyncV2, runPublishAdapterV2 };
