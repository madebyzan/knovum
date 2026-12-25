import type { AdapterAssetBlob, AdapterPlatformId, AdapterProgressReporter } from "./adapter-contract";
import { decodeAssetFiles, matchAssetByUrl, pasteImageFilesIntoEditor } from "./dom-media";
import { sleep } from "./dom-primitives";

const LOCAL_IMG_TAG_RE = /<img\b[^>]*>/giu;
const LOCAL_SRC_RE = /^(?:asset:|https?:\/\/asset\.localhost|file:|knovum-node:)/iu;

function extractMatchedAsset(
  tag: string,
  byId: ReadonlyMap<string, AdapterAssetBlob>,
  imageAssets: readonly AdapterAssetBlob[],
): AdapterAssetBlob | undefined {
  const idMatch = /data-knovum-asset-id="([^"]+)"/iu.exec(tag);
  if (idMatch?.[1]) {
    const byAssetId = byId.get(idMatch[1]);
    if (byAssetId) return byAssetId;
  }
  const srcMatch = /src="([^"]+)"/iu.exec(tag);
  if (srcMatch?.[1] && LOCAL_SRC_RE.test(srcMatch[1])) {
    return matchAssetByUrl(srcMatch[1], imageAssets);
  }
  return undefined;
}

async function uploadToWeChatCdn(doc: Document, file: File): Promise<string | null> {
  if (typeof fetch !== "function") return null;
  const href = doc.location?.href ?? "";
  const token = /[?&]token=([^&]+)/u.exec(href)?.[1];
  if (!token) return null;
  try {
    const form = new FormData();
    form.append("type", file.type || "image/png");
    form.append("name", file.name);
    form.append("file", file, file.name);
    const url = `https://mp.weixin.qq.com/cgi-bin/filetransfer?action=upload_material&f=json&scene=8&writetype=doublewrite&groupid=1&ticket_id=&ticket=&svr_time=&token=${encodeURIComponent(token)}&lang=zh_CN`;
    const res = await fetch(url, { method: "POST", credentials: "include", body: form });
    if (!res.ok) return null;
    const data = (await res.json()) as { cdn_url?: string; url?: string };
    const cdnUrl = data.cdn_url || data.url;
    return typeof cdnUrl === "string" && /^https?:\/\//iu.test(cdnUrl) ? cdnUrl : null;
  } catch {
    return null;
  }
}

async function uploadToZhihuCdn(file: File): Promise<string | null> {
  if (typeof fetch !== "function") return null;
  try {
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
    const data = (await res.json()) as { src?: string; watermark_src?: string };
    const cdnUrl = data.src || data.watermark_src;
    return typeof cdnUrl === "string" && /^https?:\/\//iu.test(cdnUrl) ? cdnUrl : null;
  } catch {
    return null;
  }
}

async function uploadAssetForPlatform(
  platformId: AdapterPlatformId,
  doc: Document,
  asset: AdapterAssetBlob,
): Promise<string | null> {
  const [file] = decodeAssetFiles([asset]);
  if (!file) return null;
  if (platformId === "wechat_official") return uploadToWeChatCdn(doc, file);
  if (platformId === "zhihu") return uploadToZhihuCdn(file);
  return null;
}

export interface InlineImageResolution {
  html: string;
  uploadedCount: number;
  unresolvedCount: number;
}

/**
 * Uploads local inline images directly through the logged-in platform's native upload API
 * so rich-text editors receive real CDN URLs (e.g. mmbiz.qpic.cn / picx.zhimg.com) instead of base64.
 */
export async function resolveInlineHtmlImages(options: {
  platformId: AdapterPlatformId;
  doc: Document;
  bodyHtml: string;
  assets: readonly AdapterAssetBlob[];
  report?: AdapterProgressReporter;
}): Promise<InlineImageResolution> {
  const imageAssets = options.assets.filter((a) => a.mimeType.startsWith("image/") && a.base64);
  if (imageAssets.length === 0 || !options.bodyHtml.includes("<img")) {
    return { html: options.bodyHtml, uploadedCount: 0, unresolvedCount: 0 };
  }
  const byId = new Map(imageAssets.map((a) => [a.assetId, a]));
  const needed = new Map<string, AdapterAssetBlob>();

  for (const match of options.bodyHtml.matchAll(LOCAL_IMG_TAG_RE)) {
    const asset = extractMatchedAsset(match[0], byId, imageAssets);
    if (asset) needed.set(asset.assetId, asset);
  }
  if (needed.size === 0) {
    return { html: options.bodyHtml, uploadedCount: 0, unresolvedCount: 0 };
  }

  await options.report?.("uploading_assets", `Uploading ${needed.size} inline image(s) to platform…`);
  const uploadedUrls = new Map<string, string>();
  await Promise.all(
    [...needed.values()].map(async (asset) => {
      const cdnUrl = await uploadAssetForPlatform(options.platformId, options.doc, asset);
      if (cdnUrl) uploadedUrls.set(asset.assetId, cdnUrl);
    }),
  );

  let unresolvedCount = 0;
  const html = options.bodyHtml.replace(LOCAL_IMG_TAG_RE, (tag) => {
    const asset = extractMatchedAsset(tag, byId, imageAssets);
    if (!asset) return tag;
    const cdnUrl = uploadedUrls.get(asset.assetId);
    if (!cdnUrl) {
      unresolvedCount += 1;
      return tag;
    }
    const srcMatch = /src="([^"]+)"/iu.exec(tag);
    return srcMatch ? tag.replace(srcMatch[0], `src="${cdnUrl}"`) : tag;
  });

  return { html, uploadedCount: uploadedUrls.size, unresolvedCount };
}

type RichContentChunk = { kind: "html"; html: string } | { kind: "image"; asset: AdapterAssetBlob };

function splitHtmlByUnresolvedLocalImages(
  bodyHtml: string,
  assets: readonly AdapterAssetBlob[],
): RichContentChunk[] {
  const imageAssets = assets.filter((a) => a.mimeType.startsWith("image/") && a.base64);
  const byId = new Map(imageAssets.map((a) => [a.assetId, a]));
  const chunks: RichContentChunk[] = [];
  let cursor = 0;

  for (const match of bodyHtml.matchAll(LOCAL_IMG_TAG_RE)) {
    const tag = match[0];
    const start = match.index ?? 0;
    const asset = extractMatchedAsset(tag, byId, imageAssets);
    const isLocalTag = Boolean(asset) || LOCAL_SRC_RE.test(/src="([^"]+)"/iu.exec(tag)?.[1] ?? "");
    if (!isLocalTag) continue;
    const before = bodyHtml.slice(cursor, start);
    if (before.trim()) chunks.push({ kind: "html", html: before });
    if (asset) chunks.push({ kind: "image", asset });
    cursor = start + tag.length;
  }

  const tail = bodyHtml.slice(cursor);
  if (tail.trim()) chunks.push({ kind: "html", html: tail });
  return chunks;
}

function moveCaretToEnd(doc: Document, el: HTMLElement): void {
  try {
    const selection = doc.getSelection();
    if (!selection) return;
    const range = doc.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
  } catch {
    // Best-effort caret placement between chunks.
  }
}

function appendHtmlChunk(doc: Document, el: HTMLElement, html: string): void {
  moveCaretToEnd(doc, el);
  el.focus();
  try {
    const dt = new DataTransfer();
    dt.setData("text/html", html);
    dt.setData("text/plain", html.replace(/<[^>]+>/gu, " ").trim());
    el.dispatchEvent(
      new ClipboardEvent("paste", { bubbles: true, cancelable: true, composed: true, clipboardData: dt }),
    );
    return;
  } catch {
    // Fall through to execCommand.
  }
  if (typeof doc.execCommand === "function") {
    try {
      doc.execCommand("insertHTML", false, html);
    } catch {
      // Ignored.
    }
  }
}

/**
 * Pastes rich HTML into an editor; if any local images could not be uploaded via platform API,
 * splits around them and pastes each image as a native File clipboard event instead of base64 HTML.
 */
export async function fillRichHtmlWithInlineImages(options: {
  doc: Document;
  el: HTMLElement;
  bodyHtml: string;
  plainText: string;
  assets: readonly AdapterAssetBlob[];
  unresolvedCount: number;
  pasteFull: (doc: Document, el: HTMLElement, html: string, plainText: string) => Promise<boolean>;
}): Promise<boolean> {
  if (options.unresolvedCount === 0) {
    return options.pasteFull(options.doc, options.el, options.bodyHtml, options.plainText);
  }
  const chunks = splitHtmlByUnresolvedLocalImages(options.bodyHtml, options.assets);
  if (chunks.length === 0) {
    return options.pasteFull(options.doc, options.el, "", options.plainText);
  }

  let firstHtmlPasted = false;
  let anyOk = false;
  for (const chunk of chunks) {
    if (chunk.kind === "html") {
      if (!firstHtmlPasted) {
        firstHtmlPasted = true;
        const ok = await options.pasteFull(
          options.doc,
          options.el,
          chunk.html,
          chunk.html.replace(/<[^>]+>/gu, " ").trim() || options.plainText,
        );
        anyOk = anyOk || ok;
      } else {
        appendHtmlChunk(options.doc, options.el, chunk.html);
        anyOk = true;
      }
      await sleep(120);
    } else {
      moveCaretToEnd(options.doc, options.el);
      if (pasteImageFilesIntoEditor(options.el, [chunk.asset], 1)) {
        anyOk = true;
        await sleep(350);
      }
    }
  }
  return anyOk;
}
