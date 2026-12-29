import { runSequential } from "../drivers/driver-contract";
import {
  type AdapterAsset,
  type AdapterRunContext,
  type FieldDiagnostic,
  fieldMismatch,
  fieldOk,
  resolveCoverImageAsset,
} from "./adapter-contract";
import { base64ToFileExpr } from "./dom-expr";
import { fillRichHtml } from "./editor-strategies";

const LOCAL_IMG_TAG_RE = /<img\b[^>]*>/giu;
export const LOCAL_SRC_RE = /^(?:asset:|https?:\/\/asset\.localhost|file:|knovum-node:)/iu;

export function matchLocalAssetUrl(url: string, images: readonly AdapterAsset[]): AdapterAsset | undefined {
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
  const idMatch = /data-knovum-asset-id="([^"]+)"/iu.exec(tag);
  if (idMatch?.[1]) {
    const byIdHit = byId.get(idMatch[1]);
    if (byIdHit) return byIdHit;
  }
  const srcMatch = /src="([^"]+)"/iu.exec(tag);
  return srcMatch?.[1] ? matchLocalAssetUrl(srcMatch[1], images) : undefined;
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
      const srcMatch = /src="([^"]+)"/iu.exec(tag);
      if (srcMatch?.[1] && LOCAL_SRC_RE.test(srcMatch[1])) unmatchedLocalCount += 1;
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
    if (cdn) uploadedUrls.set(asset.assetId, cdn);
  });

  let unresolved = unmatchedLocalCount;
  const html = bodyHtml.replace(LOCAL_IMG_TAG_RE, (tag) => {
    const asset = matchAssetForTag(tag, byId, images);
    if (!asset) return tag;
    const cdn = uploadedUrls.get(asset.assetId);
    if (!cdn) {
      unresolved += 1;
      return tag;
    }
    const srcMatch = /src="([^"]+)"/iu.exec(tag);
    return srcMatch ? tag.replace(srcMatch[0], `src="${cdn}"`) : tag;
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
 * Shared rich-HTML body + optional cover upload flow (WeChat Official Account, Zhihu).
 */
export async function fillRichBodyAndCover(
  ctx: AdapterRunContext,
  opts: {
    platform: "wechat_official" | "zhihu";
    platformLabel: string;
    bodyExpr: string;
    coverInputExpr: string;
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

  const cover = resolveCoverImageAsset(ctx.job);
  if (cover && (await ctx.driver.evaluate<boolean>(ctx.tabId, `!!(${opts.coverInputExpr})`))) {
    await ctx.driver.setFiles(ctx.tabId, opts.coverInputExpr, [cover.localPath]);
    results.push(fieldOk("cover", cover.fileName));
  }
  return results;
}
