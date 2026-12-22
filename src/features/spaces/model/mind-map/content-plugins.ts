import type { AtomRenderer, ContentPlugin, Inline, InlineContext, Primitive, Size } from "@markmap/core";
import { basicContent } from "@markmap/render";

import {
  classifyMarkdownMediaUrl,
  extractMediaDisplayLabel,
} from "../../../../shared/rich-content/markdown/media";
import {
  drawResourceGlyph,
  measureMediaPill,
  renderGalleryCountBadge,
  renderMediaPill,
  RESOURCE_ICON_GAP_PX,
  RESOURCE_ICON_SIZE_PX,
} from "./canvas-primitives";
import type { MindMapMediaKind, MindMapRichResourceKind } from "./resources";

interface MediaBadgeInline {
  readonly type: "knovumMediaBadge";
  readonly mediaKind: MindMapMediaKind;
  readonly label: string;
  readonly url: string;
}

interface ResourceStripInline {
  readonly type: "knovumResourceStrip";
  readonly kinds: readonly MindMapRichResourceKind[];
}

interface ImageSizeOptions {
  readonly loadSize?: ((src: string) => Promise<Size>) | undefined;
}

const SAFE_IMAGE_URL_RE = /^(?:https?:|asset:|#|\/|\.{1,2}\/|[^:/?#]*(?:[/?#]|$))/iu;
const DATA_IMAGE_URL_RE = /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,[a-z0-9+/=\s]+$/iu;
const SAFE_LINK_URL_RE = /^(?:https?:|knovum-node:|mailto:|tel:|#|\/|\.{1,2}\/|[^:/?#]*(?:[/?#]|$))/iu;

const THUMB_PLACEHOLDER: Size = { width: 112, height: 72 };
const THUMB_MAX_WIDTH_PX = 168;
const THUMB_MAX_HEIGHT_PX = 104;
const THUMB_MIN_WIDTH_PX = 56;
const THUMB_MIN_HEIGHT_PX = 42;
const MAX_RESOURCE_ICONS = 3;
const MAX_SHARED_IMAGE_CACHE_SIZE = 512;

/** Bounded session-level image natural-size cache so revisiting Mind Maps renders images on frame 0. */
const sharedImageSizes = new Map<string, Size | null>();

function rememberImageSize(cache: Map<string, Size | null>, src: string, size: Size | null) {
  if (cache.size >= MAX_SHARED_IMAGE_CACHE_SIZE && !cache.has(src)) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(src, size);
}

export function sanitizeMindMapImageUrl(url: string): string | undefined {
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (DATA_IMAGE_URL_RE.test(trimmed)) return trimmed;
  return SAFE_IMAGE_URL_RE.test(trimmed) ? trimmed : undefined;
}

export function sanitizeMindMapLinkUrl(url: string): string | undefined {
  const trimmed = url.trim();
  return SAFE_LINK_URL_RE.test(trimmed) ? trimmed : undefined;
}

function browserImageLoader(): ((src: string) => Promise<Size>) | undefined {
  if (typeof Image === "undefined") return undefined;
  return (src) =>
    new Promise((resolve, reject) => {
      const img = new Image();
      img.addEventListener("load", () => resolve({ width: img.naturalWidth, height: img.naturalHeight }));
      img.addEventListener("error", () => reject(new Error(`Could not load ${src}`)));
      img.src = src;
    });
}

function fitThumbnailSize(natural: Size | undefined): Size {
  if (!natural?.width || !natural.height) return THUMB_PLACEHOLDER;
  const scale = Math.min(THUMB_MAX_WIDTH_PX / natural.width, THUMB_MAX_HEIGHT_PX / natural.height, 1);
  return {
    width: Math.max(THUMB_MIN_WIDTH_PX, Math.round(natural.width * scale)),
    height: Math.max(THUMB_MIN_HEIGHT_PX, Math.round(natural.height * scale)),
  };
}

function createMediaContentPlugin(options: ImageSizeOptions = {}): ContentPlugin {
  const loadSize = options.loadSize ?? browserImageLoader();
  const sizes = options.loadSize ? new Map<string, Size | null>() : sharedImageSizes;
  const loading = new Map<string, Promise<unknown>>();

  const ensureLoaded = (src: string, ctx: InlineContext) => {
    if (!loadSize || sizes.has(src)) return;
    let task = loading.get(src);
    if (!task) {
      task = loadSize(src)
        .then(
          (size) => rememberImageSize(sizes, src, size),
          () => rememberImageSize(sizes, src, null),
        )
        .finally(() => loading.delete(src));
      loading.set(src, task);
    }
    ctx.defer?.(task);
  };

  const imageAtom: AtomRenderer<Extract<Inline, { type: "image" }>> = {
    measure(inline, style, ctx) {
      const kind = classifyMarkdownMediaUrl(inline.url);
      const label = extractMediaDisplayLabel(inline.alt ?? "", inline.url);
      if (kind !== "image") return measureMediaPill(label, style, ctx);
      const src = sanitizeMindMapImageUrl(inline.url);
      if (!src) return measureMediaPill(label, style, ctx);
      ensureLoaded(src, ctx);
      const natural = sizes.get(src);
      if (natural === null) return measureMediaPill(label, style, ctx);
      const size = fitThumbnailSize(natural);
      return { ...size, baseline: size.height };
    },
    render(inline, box, style, ctx) {
      const kind = classifyMarkdownMediaUrl(inline.url);
      const label = extractMediaDisplayLabel(inline.alt ?? "", inline.url);
      if (kind !== "image") return renderMediaPill({ kind, label }, box, style, ctx);
      const src = sanitizeMindMapImageUrl(inline.url);
      if (!src || sizes.get(src) === null) return renderMediaPill({ kind: "image", label }, box, style, ctx);
      const inset = 2;
      const galleryCount = Number((inline.data as { galleryCount?: unknown } | undefined)?.galleryCount ?? 0);
      const primitives: Primitive[] = [
        {
          kind: "rect",
          x: box.x,
          y: box.y,
          w: box.width,
          h: box.height,
          r: 6,
          fill: "var(--mm-card-bg)",
          stroke: "var(--mm-edge)",
          strokeWidth: 1,
        },
        {
          kind: "image",
          x: box.x + inset,
          y: box.y + inset,
          w: Math.max(1, box.width - inset * 2),
          h: Math.max(1, box.height - inset * 2),
          src,
          fallback: renderMediaPill({ kind: "image", label }, box, style, ctx),
        },
      ];
      if (galleryCount > 1) primitives.push(...renderGalleryCountBadge(box, galleryCount, style));
      return primitives;
    },
  };

  const badgeAtom: AtomRenderer = {
    measure: (inline, style, ctx) =>
      measureMediaPill((inline as unknown as MediaBadgeInline).label, style, ctx),
    render: (inline, box, style, ctx) => {
      const badge = inline as unknown as MediaBadgeInline;
      return renderMediaPill({ kind: badge.mediaKind, label: badge.label }, box, style, ctx);
    },
  };

  return {
    name: "knovum-media",
    styles: {
      link: (inline) => {
        const href = sanitizeMindMapLinkUrl(inline.url);
        return href ? { fill: "var(--mm-link)", decoration: { href } } : { fill: "var(--mm-link)" };
      },
    },
    atoms: {
      image: imageAtom,
      ...({ knovumMediaBadge: badgeAtom } as Record<string, AtomRenderer>),
    },
  };
}

function createResourceBadgePlugin(): ContentPlugin {
  const stripAtom: AtomRenderer = {
    measure(inline, style) {
      const { kinds } = inline as unknown as ResourceStripInline;
      const iconsWidth =
        kinds.length * RESOURCE_ICON_SIZE_PX + Math.max(0, kinds.length - 1) * RESOURCE_ICON_GAP_PX;
      return {
        width: Math.round(style.font.size * 0.45) + iconsWidth,
        height: RESOURCE_ICON_SIZE_PX,
        baseline: Math.round(RESOURCE_ICON_SIZE_PX / 2 + style.font.size * 0.32),
      };
    },
    render(inline, box) {
      const { kinds } = inline as unknown as ResourceStripInline;
      const iconsWidth =
        kinds.length * RESOURCE_ICON_SIZE_PX + Math.max(0, kinds.length - 1) * RESOURCE_ICON_GAP_PX;
      const startX = box.x + box.width - iconsWidth;
      const primitives: Primitive[] = [];
      for (let i = 0; i < kinds.length; i += 1) {
        primitives.push(
          ...drawResourceGlyph(kinds[i]!, startX + i * (RESOURCE_ICON_SIZE_PX + RESOURCE_ICON_GAP_PX), box.y),
        );
      }
      primitives.push({
        kind: "hit",
        action: "notes",
        rect: {
          x: startX - 4,
          y: box.y - 4,
          width: iconsWidth + 8,
          height: Math.max(18, RESOURCE_ICON_SIZE_PX + 8),
        },
      });
      return primitives;
    },
  };

  return {
    name: "knovum-resources",
    transform(content, node) {
      if ((node.type as string) === "media") return content;
      const raw = node.data.knovumResources as readonly MindMapRichResourceKind[] | undefined;
      if (!raw?.length) return content;
      return [
        ...content,
        { type: "knovumResourceStrip", kinds: raw.slice(0, MAX_RESOURCE_ICONS) } as unknown as Inline,
      ];
    },
    atoms: { knovumResourceStrip: stripAtom } as Record<string, AtomRenderer>,
  };
}

/**
 * Builds Knovum's complete Mind Map content plugin stack:
 * standard formatting + Tauri `asset://` thumbnails & video/audio pills + rich-block indicators.
 */
export function createMindMapContentPlugins(options: ImageSizeOptions = {}): readonly ContentPlugin[] {
  return [basicContent, createMediaContentPlugin(options), createResourceBadgePlugin()];
}
