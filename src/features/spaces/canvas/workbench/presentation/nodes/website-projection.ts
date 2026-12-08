import { spaceAssetSource } from "../../../../assets/node-preview-source";
import type { SpaceWebsitePayload } from "../../../../model/nodes/node-payload";
import { truncateUtf16 } from "../../../../model/text";
import type { CanvasNodePresentationContext } from "../../../core/preview-policy";
import { isRedundantWebsiteHost } from "./website-host";

const WEBSITE_SUMMARY_CHARACTERS = 600;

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

/** Excerpt text appears in `standard` / `full` (and interactive), staying quiet in `compact`. */
export function showsWebsiteSummary(context: CanvasNodePresentationContext): boolean {
  return context.mode === "interactive" || context.viewport.level !== "compact";
}

/** Hero preview images are primary visual identity and stay visible across all mounted DOM tiers. */
export function showsWebsitePreviewImage(_context: CanvasNodePresentationContext): boolean {
  return true;
}
