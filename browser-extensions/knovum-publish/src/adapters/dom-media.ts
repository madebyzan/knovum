import type { AdapterAssetBlob, AdapterPayload } from "./adapter-contract";
import { cdpSetInputFiles, hasCdpBridge } from "./cdp-bridge";
import { queryFirst, sleep, waitForAnySelector } from "./dom-primitives";

export function decodeAssetFiles(assets: readonly AdapterAssetBlob[]): File[] {
  return assets
    .filter((asset) => Boolean(asset.base64))
    .map((asset) => {
      const binary = atob(asset.base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      return new File([bytes], asset.fileName, { type: asset.mimeType });
    });
}

export function matchAssetByUrl(url: string, assets: readonly AdapterAssetBlob[]): AdapterAssetBlob | undefined {
  let decoded = url;
  try {
    decoded = decodeURIComponent(url);
  } catch {
    // Use raw URL if percent-decoding fails.
  }
  const normalized = decoded.replace(/\\/gu, "/");
  return assets.find(
    (asset) => normalized.endsWith(`/${asset.fileName}`) || normalized.endsWith(asset.fileName),
  );
}

/**
 * Cleans local `asset://` / `asset.localhost` image references in `bodyMarkdown` so Markdown editors
 * don't receive broken local links; rich HTML inline images are uploaded via `dom-image-upload.ts`.
 */
export function hydratePayloadInlineAssets(
  payload: AdapterPayload,
  assets: readonly AdapterAssetBlob[],
): AdapterPayload {
  const imageAssets = assets.filter((a) => a.mimeType.startsWith("image/"));
  if (imageAssets.length === 0) return payload;

  const bodyMarkdown = payload.bodyMarkdown.replace(
    /!\[([^\]]*)\]\(([^)]+)\)/gu,
    (full, alt: string, dest: string) => {
      if (!/^(?:asset:|https?:\/\/asset\.localhost|file:|knovum-node:)/iu.test(dest.trim())) {
        return full;
      }
      const matched = matchAssetByUrl(dest.trim(), imageAssets);
      const label = alt.trim() || matched?.fileName || "image";
      return `<!-- ${label} -->`;
    },
  );

  return { ...payload, bodyMarkdown };
}

export function attachFilesToInput(input: HTMLInputElement, assets: readonly AdapterAssetBlob[]): boolean {
  const files = decodeAssetFiles(assets);
  if (files.length === 0) return false;
  const dt = new DataTransfer();
  for (const file of files) {
    dt.items.add(file);
  }
  try {
    input.files = dt.files;
  } catch {
    Object.defineProperty(input, "files", { configurable: true, value: dt.files });
  }
  input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
  return true;
}

/**
 * Prefers zero-copy CDP `DOM.setFileInputFiles` with local absolute paths (supports 1GB+ videos
 * without JS memory or base64 overhead), falling back to DataTransfer File injection.
 */
export async function attachFilesToInputAsync(
  input: HTMLInputElement,
  assets: readonly AdapterAssetBlob[],
): Promise<boolean> {
  if (assets.length === 0) return false;
  const localPaths = assets.map((a) => a.localPath).filter((p): p is string => Boolean(p));
  if (hasCdpBridge() && localPaths.length === assets.length) {
    if (await cdpSetInputFiles(input, localPaths)) {
      return true;
    }
  }
  return attachFilesToInput(input, assets);
}

export function pasteImageFilesIntoEditor(
  el: HTMLElement,
  assets: readonly AdapterAssetBlob[],
  maxCount = 9,
): boolean {
  const images = assets.filter((a) => a.mimeType.startsWith("image/") && a.base64).slice(0, maxCount);
  if (images.length === 0) return false;
  try {
    const dt = new DataTransfer();
    for (const file of decodeAssetFiles(images)) dt.items.add(file);
    el.focus();
    el.dispatchEvent(
      new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        composed: true,
        clipboardData: dt,
      }),
    );
    return true;
  } catch {
    return false;
  }
}

export async function attachOptionalImages(options: {
  doc: Document;
  selectors: readonly string[];
  assets: readonly AdapterAssetBlob[];
  maxCount: number;
  fieldName: string;
  filled: string[];
  onUploading: () => Promise<void>;
}): Promise<boolean> {
  if (options.assets.length === 0) return false;
  const input = queryFirst<HTMLInputElement>(options.doc, options.selectors);
  if (!input) return false;
  await options.onUploading();
  const attached = await attachFilesToInputAsync(input, options.assets.slice(0, options.maxCount));
  if (!attached) return false;
  options.filled.push(options.fieldName);
  return true;
}

async function resolveMediaInput(
  doc: Document,
  selectors: readonly string[],
  triggerSelectors?: readonly string[],
): Promise<HTMLInputElement | null> {
  const existing = queryFirst<HTMLInputElement>(doc, selectors);
  if (existing || !triggerSelectors?.length) return existing;
  const trigger = queryFirst<HTMLElement>(doc, triggerSelectors);
  if (!trigger) return null;
  trigger.click();
  await sleep(500);
  return waitForAnySelector<HTMLInputElement>(doc, selectors, 6_000);
}

export async function attachOptionalMedia(options: {
  doc: Document;
  assets: readonly AdapterAssetBlob[];
  videoSelectors: readonly string[];
  imageSelectors: readonly string[];
  triggerSelectors?: readonly string[];
  maxImages: number;
  filled: string[];
  onUploading: (isVideo: boolean) => Promise<void>;
}): Promise<boolean> {
  const videos = options.assets.filter((a) => a.mimeType.startsWith("video/"));
  const images = options.assets.filter((a) => a.mimeType.startsWith("image/"));
  const isVideo = videos.length > 0;
  const chosen = isVideo ? [videos[0]!] : images.slice(0, options.maxImages);
  if (chosen.length === 0) return false;

  const selectors = isVideo ? options.videoSelectors : options.imageSelectors;
  const input = await resolveMediaInput(options.doc, selectors, options.triggerSelectors);
  if (!input) return false;
  await options.onUploading(isVideo);
  const attached = await attachFilesToInputAsync(input, chosen);
  if (!attached) return false;
  options.filled.push(isVideo ? "video" : "media");
  await sleep(isVideo ? 1_200 : 400);
  return true;
}
