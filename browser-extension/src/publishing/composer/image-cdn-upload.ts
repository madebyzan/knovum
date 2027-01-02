import { normalize } from "pathe";

import { runSequential } from "../drivers/driver-contract";
import {
  type AdapterAsset,
  type AdapterRunContext,
  type FieldDiagnostic,
  fieldMismatch,
  fieldMissing,
  fieldOk,
  resolveCoverImageAsset,
} from "./adapter-contract";
import { base64ToFileExpr } from "./dom-expr";
import { fillRichHtml } from "./editor-strategies";

const LOCAL_IMG_TAG_RE = /<img\b[^>]*>/giu;
const ASSET_ID_ATTR_RE = /\bdata-knovum-asset-id=(?:"([^"]+)"|'([^']+)')/iu;
const SRC_ATTR_RE = /\bsrc=(?:"([^"]+)"|'([^']+)')/iu;
export const LOCAL_SRC_RE = /^(?:asset:|https?:\/\/asset\.localhost|file:|knovum-node:)/iu;

function extractAttrValue(match: RegExpExecArray | null): string | undefined {
  return match?.[1] ?? match?.[2];
}

export function sanitizeCdnUrlForHtmlAttr(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.href
      .replace(/&/gu, "&amp;")
      .replace(/"/gu, "&quot;")
      .replace(/</gu, "&lt;")
      .replace(/>/gu, "&gt;");
  } catch {
    return null;
  }
}

export function matchLocalAssetUrl(url: string, images: readonly AdapterAsset[]): AdapterAsset | undefined {
  if (!LOCAL_SRC_RE.test(url)) return undefined;
  let decoded = url;
  try {
    decoded = decodeURIComponent(url);
  } catch {
    // Keep raw URL if percent-decoding fails.
  }
  const norm = normalize(decoded);
  return images.find((asset) => {
    const localNorm = asset.localPath ? normalize(asset.localPath) : "";
    return (
      norm === localNorm ||
      (localNorm.length > 0 && norm.endsWith(localNorm)) ||
      norm.endsWith(`/${asset.fileName}`)
    );
  });
}

function matchAssetForTag(
  tag: string,
  byId: ReadonlyMap<string, AdapterAsset>,
  images: readonly AdapterAsset[],
): AdapterAsset | undefined {
  const idValue = extractAttrValue(ASSET_ID_ATTR_RE.exec(tag));
  if (idValue) {
    const byIdHit = byId.get(idValue);
    if (byIdHit) return byIdHit;
  }
  const srcValue = extractAttrValue(SRC_ATTR_RE.exec(tag));
  return srcValue ? matchLocalAssetUrl(srcValue, images) : undefined;
}

async function uploadImageViaPageOrigin(
  ctx: AdapterRunContext,
  platform: "wechat_official" | "zhihu",
  asset: AdapterAsset,
  base64: string,
): Promise<string | null> {
  const fileExpr = base64ToFileExpr(base64, asset.fileName, asset.mimeType);
  const expr =
    platform === "wechat_official"
      ? `(async () => {
          const token = /[?&]token=([^&]+)/u.exec(location.href)?.[1];
          if (!token) return null;
          const file = ${fileExpr};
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
        })()`
      : `(async () => {
          const file = ${fileExpr};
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
    return await ctx.driver.evaluate<string | null>(ctx.tabId, expr);
  } catch {
    return null;
  }
}

export interface InlineCdnOutcome {
  readonly html: string;
  readonly uploaded: number;
  readonly unresolved: number;
}

/**
 * Replaces local `asset://` image tags in `bodyHtml` with real platform CDN URLs by uploading
 * inside the logged-in page's origin before pasting HTML into the editor.
 */
export async function resolveInlineImagesToCdn(
  ctx: AdapterRunContext,
  platform: "wechat_official" | "zhihu",
  bodyHtml: string,
): Promise<InlineCdnOutcome> {
  const images = ctx.job.assets.filter((a) => a.mimeType.startsWith("image/"));
  if (images.length === 0 || !bodyHtml.includes("<img")) {
    return { html: bodyHtml, uploaded: 0, unresolved: 0 };
  }
  const byId = new Map(images.map((a) => [a.assetId, a]));
  const needed = new Map<string, AdapterAsset>();
  let unmatchedLocalCount = 0;
  for (const match of bodyHtml.matchAll(LOCAL_IMG_TAG_RE)) {
    const tag = match[0];
    const asset = matchAssetForTag(tag, byId, images);
    if (asset) {
      needed.set(asset.assetId, asset);
    } else {
      const srcValue = extractAttrValue(SRC_ATTR_RE.exec(tag));
      if (srcValue && LOCAL_SRC_RE.test(srcValue)) unmatchedLocalCount += 1;
    }
  }
  if (needed.size === 0) return { html: bodyHtml, uploaded: 0, unresolved: unmatchedLocalCount };

  await ctx.report({
    status: "uploading_assets",
    stepMessage: `Uploading ${needed.size} inline image(s) to ${platform} CDN…`,
  });

  const uploadedUrls = new Map<string, string>();
  await runSequential([...needed.values()], async (asset) => {
    const b64 = await ctx.readAssetBase64(asset);
    if (!b64) return;
    const cdn = await uploadImageViaPageOrigin(ctx, platform, asset, b64);
    const escapedCdn = cdn ? sanitizeCdnUrlForHtmlAttr(cdn) : null;
    if (escapedCdn) uploadedUrls.set(asset.assetId, escapedCdn);
  });

  let unresolved = unmatchedLocalCount;
  const html = bodyHtml.replace(LOCAL_IMG_TAG_RE, (tag) => {
    const asset = matchAssetForTag(tag, byId, images);
    if (!asset) return tag;
    const escapedCdn = uploadedUrls.get(asset.assetId);
    if (!escapedCdn) {
      unresolved += 1;
      return tag;
    }
    const srcMatch = SRC_ATTR_RE.exec(tag);
    return srcMatch ? tag.replace(srcMatch[0], () => `src="${escapedCdn}"`) : tag;
  });

  return { html, uploaded: uploadedUrls.size, unresolved };
}

export function buildImageUploadDiagnostic(
  uploaded: number,
  unresolved: number,
  platformLabel: string,
): FieldDiagnostic | null {
  if (uploaded === 0 && unresolved === 0) return null;
  return unresolved === 0
    ? fieldOk("images", `${uploaded} CDN image(s)`)
    : fieldMismatch(
        "images",
        `${uploaded + unresolved} CDN images`,
        `${uploaded} uploaded`,
        `Some local images could not be uploaded to ${platformLabel} CDN`,
      );
}

/**
 * Resolves inline local images to platform CDN URLs and pastes the rich HTML body.
 */
export async function fillRichBodyWithCdnImages(
  ctx: AdapterRunContext,
  opts: {
    platform: "wechat_official" | "zhihu";
    platformLabel: string;
    bodyExpr: string;
  },
): Promise<FieldDiagnostic[]> {
  const results: FieldDiagnostic[] = [];
  const { payload } = ctx.job;
  const cdn = await resolveInlineImagesToCdn(ctx, opts.platform, payload.bodyHtml);
  const imageDiag = buildImageUploadDiagnostic(cdn.uploaded, cdn.unresolved, opts.platformLabel);
  if (imageDiag) results.push(imageDiag);

  results.push(
    await fillRichHtml(ctx, {
      field: "body",
      elemExpr: opts.bodyExpr,
      html: cdn.html,
      plainText: payload.plainText,
    }),
  );
  return results;
}

/**
 * Uploads the resolved cover image asset when present, emitting `fieldMissing` if the input is absent.
 */
export async function uploadCoverAsset(
  ctx: AdapterRunContext,
  coverInputExpr: string,
  platformLabel: string,
): Promise<FieldDiagnostic | null> {
  const cover = resolveCoverImageAsset(ctx.job);
  if (!cover) return null;
  const hasInput = await ctx.driver.evaluate<boolean>(ctx.tabId, `!!(${coverInputExpr})`);
  if (!hasInput) {
    return fieldMissing("cover", `${platformLabel} cover upload input not found`);
  }
  await ctx.driver.setFiles(ctx.tabId, coverInputExpr, [cover.localPath]);
  return fieldOk("cover", cover.fileName);
}
