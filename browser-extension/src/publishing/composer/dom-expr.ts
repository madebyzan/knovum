/**
 * Pure JavaScript expression builders executed inside CDP `Runtime.evaluate`.
 * Keeps 100% of control flow outside the target page and transparently pierces open Shadow DOMs.
 */

const DEEP_QUERY_ALL_IIFE = `(function __kDeepAll(sel, root) {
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

export function q(selector: string): string {
  return `document.querySelector(${JSON.stringify(selector)})`;
}

export function qAny(selectors: readonly string[]): string {
  return `((sels) => {
    for (const s of sels) {
      const el = document.querySelector(s);
      if (el) return el;
    }
    return null;
  })(${JSON.stringify(selectors)})`;
}

export function deepQ(selector: string, rootExpr = "document"): string {
  return `(${DEEP_QUERY_ALL_IIFE}(${JSON.stringify(selector)}, ${rootExpr})[0] || null)`;
}

export function deepQAll(selector: string, rootExpr = "document"): string {
  return `${DEEP_QUERY_ALL_IIFE}(${JSON.stringify(selector)}, ${rootExpr})`;
}

export function deepQAny(selectors: readonly string[], rootExpr = "document"): string {
  return `((sels, root) => {
    const fn = ${DEEP_QUERY_ALL_IIFE};
    for (const s of sels) {
      const hit = fn(s, root)[0];
      if (hit) return hit;
    }
    return null;
  })(${JSON.stringify(selectors)}, ${rootExpr})`;
}

export function byText(text: string, rootExpr = "document.body", pickFirst = false): string {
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

export function anyText(texts: readonly string[], maxX = 1e6, rootExpr = "document.body"): string {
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

export function focusEndExpr(elemExpr: string): string {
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

export function focusSelectAllExpr(elemExpr: string): string {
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

export function setControlledValueExpr(elemExpr: string, value: string): string {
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

export function highlightButtonExpr(elemExpr: string): string {
  return `(() => {
    const el = ${elemExpr};
    if (!el) return false;
    if (typeof el.scrollIntoView === "function") el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.style.outline = "2px solid #2563EB";
    el.style.outlineOffset = "3px";
    return true;
  })()`;
}

export function base64ToFileExpr(base64: string, fileName: string, mimeType: string): string {
  return `(() => {
    const bin = atob(${JSON.stringify(base64)});
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return new File([bytes], ${JSON.stringify(fileName)}, { type: ${JSON.stringify(mimeType)} });
  })()`;
}

export const WECHAT_TOKEN_RE = /[?&]token=([^&]+)/u;

export function extractWechatToken(url: string): string | null {
  return WECHAT_TOKEN_RE.exec(url)?.[1] ?? null;
}
