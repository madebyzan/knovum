import { pollUntil, sleep } from "../drivers/driver-contract";
import {
  type AdapterAsset,
  type AdapterRunContext,
  type FieldDiagnostic,
  fieldMismatch,
  fieldMissing,
  fieldOk,
} from "./adapter-contract";

interface XEngineState {
  composer: boolean;
  draftOk?: boolean;
  blocks?: number;
  imgs?: number;
  busy?: boolean;
  textBlocks?: number;
  hasCover?: boolean;
  dialogs?: number;
  title?: string;
}

/**
 * Battle-tested Draft.js React fiber engine ported from `mdldm-maitian-publisher/lib/engine.js`
 * for X Long-Form Articles (`x.com/compose/articles/edit/...`).
 * Controls Draft.js `editorState`/`onChange` directly, uses zero-width guard against Markdown
 * hijack, polls `state()` after every segment, and rolls back with `undo()` on overwrite.
 */
const X_ARTICLE_RUNTIME_FN = `function __knovumXArticle(cmd, arg) {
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

async function execArticle<T>(ctx: AdapterRunContext, cmd: string, arg: unknown = null): Promise<T> {
  return ctx.driver.evaluate<T>(
    ctx.tabId,
    `(${X_ARTICLE_RUNTIME_FN})(${JSON.stringify(cmd)}, ${JSON.stringify(arg)})`,
  );
}

function waitArticleState(
  ctx: AdapterRunContext,
  predicate: (st: XEngineState) => boolean,
  timeoutMs: number,
): Promise<XEngineState | null> {
  return pollUntil<XEngineState>(
    async () => {
      const st = await execArticle<XEngineState>(ctx, "state");
      return st && predicate(st) ? st : null;
    },
    { timeoutMs, intervalMs: 600 },
  );
}

async function fillXArticleTitle(ctx: AdapterRunContext): Promise<FieldDiagnostic | null> {
  if (!ctx.job.payload.title) return null;
  await execArticle(ctx, "setTitle", ctx.job.payload.title);
  await sleep(300);
  const st = await execArticle<XEngineState>(ctx, "state");
  return st.title?.trim() === ctx.job.payload.title.trim()
    ? fieldOk("title", `${[...ctx.job.payload.title].length} chars`)
    : fieldMismatch("title", ctx.job.payload.title, st.title || "");
}

async function fillXArticleCover(ctx: AdapterRunContext): Promise<FieldDiagnostic | null> {
  const images = ctx.job.assets.filter((a) => a.mimeType.startsWith("image/"));
  const cover: AdapterAsset | undefined =
    images.find((a) => a.assetId === ctx.job.payload.coverAssetId) ?? images[0];
  if (!cover) return null;
  const b64 = await ctx.readAssetBase64(cover);
  if (!b64) return null;
  await execArticle(ctx, "setCover", { b64, name: cover.fileName, mime: cover.mimeType });
  await sleep(1_200);
  const dlg = await waitArticleState(ctx, (s) => Boolean(s.hasCover || (s.dialogs ?? 0) > 0), 18_000);
  if (dlg && (dlg.dialogs ?? 0) > 0) {
    await execArticle(ctx, "applyDialog");
    await sleep(1_200);
  }
  const settled = await waitArticleState(ctx, (s) => Boolean(s.hasCover && !s.busy), 25_000);
  return settled ? fieldOk("cover", cover.fileName) : fieldMismatch("cover", cover.fileName, "not applied");
}

async function fillXArticleBody(ctx: AdapterRunContext): Promise<FieldDiagnostic> {
  const html = ctx.job.payload.bodyHtml.replace(/^<section\b[^>]*>([\s\S]*)<\/section>\s*$/iu, "$1").trim();
  const before = await execArticle<XEngineState>(ctx, "state");
  await execArticle(ctx, "pasteHTML", html || `<p>${ctx.job.payload.plainText}</p>`);
  const after = await waitArticleState(
    ctx,
    (s) => (s.blocks ?? 0) !== (before.blocks ?? 0) || (s.imgs ?? 0) < (before.imgs ?? 0),
    10_000,
  );
  if (!after) return fieldMismatch("body", "article blocks", "no change detected");
  const shrank = (after.blocks ?? 0) < (before.blocks ?? 0) || (after.imgs ?? 0) < (before.imgs ?? 0);
  if (shrank) {
    await execArticle(ctx, "undo");
    return fieldMismatch("body", "article blocks", "rolled back overwrite");
  }
  await execArticle(ctx, "cleanup");
  const finalState = await execArticle<XEngineState>(ctx, "state");
  return fieldOk("body", `${finalState.textBlocks ?? 0} blocks`);
}

export async function fillXArticle(ctx: AdapterRunContext): Promise<FieldDiagnostic[]> {
  const ready = await waitArticleState(ctx, (s) => Boolean(s.composer && s.draftOk), 20_000);
  if (!ready) return [fieldMissing("body", "X Article Draft.js composer did not initialize")];

  const results: FieldDiagnostic[] = [];
  const titleDiag = await fillXArticleTitle(ctx);
  if (titleDiag) results.push(titleDiag);
  const coverDiag = await fillXArticleCover(ctx);
  if (coverDiag) results.push(coverDiag);
  results.push(await fillXArticleBody(ctx));
  return results;
}
