const IMAGE_GROUP_LAYOUTS = [
  "auto",
  "gallery",
  "compare",
  "masonry",
  "cards",
  "media-left",
  "media-right",
  "stack",
] as const;
export type ImageGroupLayout = (typeof IMAGE_GROUP_LAYOUTS)[number];

export type ImageGroupFit = "cover" | "contain";

const IMAGE_GROUP_LAYOUT_SET = new Set<string>(IMAGE_GROUP_LAYOUTS);

export function normalizeImageGroupLayout(value: unknown): ImageGroupLayout {
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (IMAGE_GROUP_LAYOUT_SET.has(normalized)) return normalized as ImageGroupLayout;
  }
  return "auto";
}

export function normalizeImageGroupFit(value: unknown): ImageGroupFit {
  return typeof value === "string" && value.trim().toLowerCase() === "contain" ? "contain" : "cover";
}

export function supportsImageGroupFit(layout: ImageGroupLayout): boolean {
  return layout === "auto" || layout === "gallery" || layout === "cards";
}

export function isEditorialLayout(layout: ImageGroupLayout): boolean {
  return layout === "media-left" || layout === "media-right";
}

export function isRichCaptionLayout(layout: ImageGroupLayout): boolean {
  return layout === "cards" || isEditorialLayout(layout);
}

/** Resolves effective visual column count for auto/gallery/cards/masonry grids. */
export function resolveImageGroupColumns(layout: ImageGroupLayout, count: number): number {
  if (count <= 1 || layout === "stack" || layout === "compare" || isEditorialLayout(layout)) return 1;
  if (layout === "masonry") return count >= 5 ? 3 : 2;
  return count === 2 || count === 4 ? 2 : 3;
}

export interface LightboxImage {
  readonly src: string;
  readonly caption: string;
}

interface ImageGroupCaption {
  readonly title: string;
  readonly description: string;
}

/** Splits an image's `alt` into optional card title and description (`Title | Description`). */
export function parseImageGroupCaption(alt: string): ImageGroupCaption {
  const trimmed = alt.trim();
  if (!trimmed) return { title: "", description: "" };
  const sepIndex = trimmed.indexOf("|");
  if (sepIndex === -1) return { title: trimmed, description: "" };
  return {
    title: trimmed.slice(0, sepIndex).trim(),
    description: trimmed
      .slice(sepIndex + 1)
      .trim()
      .replaceAll("<br>", "\n"),
  };
}

/** Formats any image caption (including `Title | Desc<br>...`) as clean single-line text for non-card layouts. */
export function formatImagePlainCaption(alt: string): string {
  const { title, description } = parseImageGroupCaption(alt);
  const cleanDesc = description.replace(/\s*\n+\s*/gu, " ").trim();
  if (title && cleanDesc) return `${title} — ${cleanDesc}`;
  return title || cleanDesc;
}

/** Serializes separate title & description inputs back into standard Markdown image `alt` text. */
export function formatImageCardCaption(
  title: string,
  description: string,
  options?: { trimEdges?: boolean },
): string {
  const trimEdges = options?.trimEdges ?? true;
  const cleanTitle = title.replaceAll("|", "｜");
  const cleanDesc = description.replace(/\r\n?/gu, "\n").replaceAll("\n", "<br>");
  const finalTitle = trimEdges ? cleanTitle.trim() : cleanTitle;
  const finalDesc = trimEdges ? cleanDesc.trim() : cleanDesc;
  if (finalTitle && finalDesc) return `${finalTitle} | ${finalDesc}`;
  if (finalTitle) return finalTitle;
  return finalDesc ? `| ${finalDesc}` : "";
}
