import { spaceAssetSource } from "../../../../assets/node-preview-source";
import type { SpaceWebsitePayload } from "../../../../model/nodes/node-payload";
import { truncateUtf16 } from "../../../../model/text";
import type { CanvasNodePresentationContext } from "../../../core/preview-policy";
import { isRedundantWebsiteHost } from "./website-host";

const WEBSITE_SUMMARY_CHARACTERS = 600;
/** Excerpt text needs the standard preview budget; a hero image needs the wider one. */
const SUMMARY_PREVIEW_ITEMS = 2;
const PREVIEW_IMAGE_ITEMS = 4;

function showsWebsiteContent(context: CanvasNodePresentationContext, minimumPreviewItems: number): boolean {
  return context.mode === "interactive" || context.viewport.previewItemLimit >= minimumPreviewItems;
}

/** The saved site name earns its place only when it says more than the title and the host. */
export function websiteSourceName(data: SpaceWebsitePayload, host: string): string | undefined {
  const name = data.siteName?.trim();
  if (!name || name === data.title) return undefined;
  if (isRedundantWebsiteHost(name, host)) return undefined;
  return name;
}

export function websiteSummary(data: SpaceWebsitePayload): string | undefined {
  const value = data.description || data.contentPreview;
  if (!value) return undefined;
  return truncateUtf16(value.replace(/\s+/gu, " ").trim(), WEBSITE_SUMMARY_CHARACTERS);
}

export function websiteFaviconSource(data: SpaceWebsitePayload): string | undefined {
  return data.faviconPath ? spaceAssetSource(data.faviconPath) : undefined;
}

export function websitePreviewSource(data: SpaceWebsitePayload): string | undefined {
  return data.previewImagePath ? spaceAssetSource(data.previewImagePath) : undefined;
}

export function showsWebsiteSummary(context: CanvasNodePresentationContext): boolean {
  return showsWebsiteContent(context, SUMMARY_PREVIEW_ITEMS);
}

export function showsWebsitePreviewImage(context: CanvasNodePresentationContext): boolean {
  return showsWebsiteContent(context, PREVIEW_IMAGE_ITEMS);
}
