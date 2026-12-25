import { pollUntil, runSequential, sleep } from "../drivers/driver-contract";
import type { AdapterAsset, AdapterRunContext } from "./adapter-contract";

const MD_IMAGE_RE = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/gu;
const LOCAL_SRC_RE = /^(?:asset:|https?:\/\/asset\.localhost|file:|knovum-node:)/iu;
const CDN_URL_RE = /!\[[^\]]*\]\((https?:\/\/[^\s)]+)\)/u;

function matchAssetForUrl(url: string, images: readonly AdapterAsset[]): AdapterAsset | undefined {
  if (!LOCAL_SRC_RE.test(url)) return undefined;
  let decoded = url;
  try {
    decoded = decodeURIComponent(url);
  } catch {
    // Keep raw URL if percent-decoding fails.
  }
  const norm = decoded.replace(/\\/gu, "/");
  return images.find((asset) => {
    const localNorm = asset.localPath.replace(/\\/gu, "/");
    return norm === localNorm || norm.endsWith(`/${asset.fileName}`) || norm.endsWith(asset.fileName);
  });
}

function buildDispatchFileExpr(
  editorExpr: string,
  eventType: "paste" | "drop",
  asset: AdapterAsset,
  base64: string,
): string {
  const clearAndDispatch =
    eventType === "paste"
      ? `const target = el.querySelector?.("textarea") || el;
         target.focus?.();
         const dt = new DataTransfer();
         dt.items.add(file);
         const ev = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true });
         target.dispatchEvent(ev);`
      : `const dt = new DataTransfer();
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

function readEditorTextExpr(editorExpr: string): string {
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

async function waitUploadedCdnUrl(
  ctx: AdapterRunContext,
  editorExpr: string,
  timeoutMs: number,
): Promise<string | null> {
  return pollUntil<string>(
    async () => {
      const text = await ctx.driver
        .evaluate<string>(ctx.tabId, readEditorTextExpr(editorExpr), { userGesture: false })
        .catch(() => "");
      const hit = CDN_URL_RE.exec(text) ?? /(https?:\/\/[^\s)"'<>]+)/u.exec(text);
      return hit?.[1] ?? null;
    },
    { timeoutMs, intervalMs: 450 },
  );
}

async function uploadSingleMarkdownImage(
  ctx: AdapterRunContext,
  editorExpr: string,
  asset: AdapterAsset,
): Promise<string | null> {
  const b64 = await ctx.readAssetBase64(asset);
  if (!b64) return null;

  await ctx.driver.evaluate(ctx.tabId, buildDispatchFileExpr(editorExpr, "paste", asset, b64));
  const fromPaste = await waitUploadedCdnUrl(ctx, editorExpr, 10_000);
  if (fromPaste) return fromPaste;

  await ctx.driver.evaluate(ctx.tabId, buildDispatchFileExpr(editorExpr, "drop", asset, b64));
  const fromDrop = await waitUploadedCdnUrl(ctx, editorExpr, 10_000);
  if (fromDrop) return fromDrop;

  await sleep(200);
  return null;
}

export interface MarkdownCdnOutcome {
  readonly markdown: string;
  readonly uploaded: number;
  readonly unresolved: number;
}

/**
 * Uploads local `asset://` Markdown images through the editor's native paste/drop CDN uploader
 * (Juejin ByteMD, CSDN) and rewrites every Markdown image link to a real `https://` CDN URL.
 * Never leaves broken `asset://localhost/...` URLs inside the editor.
 */
export async function resolveMarkdownImagesToCdn(
  ctx: AdapterRunContext,
  editorExpr: string,
  bodyMarkdown: string,
): Promise<MarkdownCdnOutcome> {
  const images = ctx.job.assets.filter((a) => a.mimeType.startsWith("image/"));
  if (!bodyMarkdown.includes("![")) return { markdown: bodyMarkdown, uploaded: 0, unresolved: 0 };

  const needed = new Map<string, AdapterAsset>();
  let hasLocalRef = false;
  for (const match of bodyMarkdown.matchAll(MD_IMAGE_RE)) {
    const url = match[2] ?? "";
    if (!LOCAL_SRC_RE.test(url)) continue;
    hasLocalRef = true;
    const asset = matchAssetForUrl(url, images);
    if (asset) needed.set(asset.assetId, asset);
  }
  if (!hasLocalRef) return { markdown: bodyMarkdown, uploaded: 0, unresolved: 0 };

  const uploadedUrls = new Map<string, string>();
  if (needed.size > 0) {
    await ctx.report({
      status: "uploading_assets",
      stepMessage: `Uploading ${needed.size} Markdown image(s) to platform CDN…`,
    });
    await runSequential([...needed.values()], async (asset) => {
      const cdn = await uploadSingleMarkdownImage(ctx, editorExpr, asset);
      if (cdn) uploadedUrls.set(asset.assetId, cdn);
    });
  }

  let unresolved = 0;
  const markdown = bodyMarkdown.replace(MD_IMAGE_RE, (full, alt: string, url: string) => {
    if (!LOCAL_SRC_RE.test(url)) return full;
    const asset = matchAssetForUrl(url, images);
    const cdn = asset ? uploadedUrls.get(asset.assetId) : undefined;
    if (cdn) return `![${alt}](${cdn})`;
    unresolved += 1;
    const cleanAlt = alt.trim();
    return cleanAlt ? `> [配图待手动上传：${cleanAlt}]` : "";
  });

  return { markdown, uploaded: uploadedUrls.size, unresolved };
}
