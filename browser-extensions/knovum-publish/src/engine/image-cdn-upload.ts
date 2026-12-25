import { runSequential } from "../drivers/driver-contract";
import type { AdapterAsset, AdapterRunContext } from "./adapter-contract";

const LOCAL_IMG_TAG_RE = /<img\b[^>]*>/giu;
const LOCAL_SRC_RE = /^(?:asset:|https?:\/\/asset\.localhost|file:|knovum-node:)/iu;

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
  if (!srcMatch?.[1] || !LOCAL_SRC_RE.test(srcMatch[1])) return undefined;
  let decoded = srcMatch[1];
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // Keep raw src.
  }
  const norm = decoded.replace(/\\/gu, "/");
  return images.find((asset) => norm.endsWith(`/${asset.fileName}`) || norm.endsWith(asset.fileName));
}

async function uploadImageViaPageOrigin(
  ctx: AdapterRunContext,
  platform: "wechat_official" | "zhihu",
  asset: AdapterAsset,
  base64: string,
): Promise<string | null> {
  const expr =
    platform === "wechat_official"
      ? `(async () => {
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
        })()`
      : `(async () => {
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
  for (const match of bodyHtml.matchAll(LOCAL_IMG_TAG_RE)) {
    const asset = matchAssetForTag(match[0], byId, images);
    if (asset) needed.set(asset.assetId, asset);
  }
  if (needed.size === 0) return { html: bodyHtml, uploaded: 0, unresolved: 0 };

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

  let unresolved = 0;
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
