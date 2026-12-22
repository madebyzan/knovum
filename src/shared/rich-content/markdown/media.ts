const VIDEO_EXTENSION_PATTERN = /\.(?:mp4|webm|mov|m4v)$/iu;
const AUDIO_EXTENSION_PATTERN = /\.(?:mp3|wav|m4a|ogg|opus|flac|aac)$/iu;
const PENDING_MEDIA_DIRECTIVE_PATTERN = /^knovum-gen:\/\/(image|video)(?:\?|$)/iu;

export type PendingMediaKind = "image" | "video";
export type MarkdownMediaKind = "image" | "video" | "audio" | "pending-image" | "pending-video";

function normalizedMediaPath(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return "";
  const withoutQuery = trimmed.split(/[?#]/u)[0] ?? trimmed;
  try {
    return decodeURIComponent(withoutQuery);
  } catch {
    return withoutQuery;
  }
}

export function isVideoMediaUrl(url: string): boolean {
  const path = normalizedMediaPath(url);
  return path.length > 0 && VIDEO_EXTENSION_PATTERN.test(path);
}

export function isAudioMediaUrl(url: string): boolean {
  const path = normalizedMediaPath(url);
  return path.length > 0 && AUDIO_EXTENSION_PATTERN.test(path);
}

export function parsePendingMediaDirective(url: string): { readonly kind: PendingMediaKind } | undefined {
  const match = PENDING_MEDIA_DIRECTIVE_PATTERN.exec(url.trim());
  if (!match?.[1]) return undefined;
  return { kind: match[1].toLowerCase() as PendingMediaKind };
}

export function classifyMarkdownMediaUrl(url: string): MarkdownMediaKind {
  const pending = parsePendingMediaDirective(url);
  if (pending) return pending.kind === "video" ? "pending-video" : "pending-image";
  if (isVideoMediaUrl(url)) return "video";
  if (isAudioMediaUrl(url)) return "audio";
  return "image";
}

/** Resolves a clean human-readable label for embedded media, falling back to the decoded URL basename. */
export function extractMediaDisplayLabel(caption: string, url: string): string {
  const trimmedCaption = caption.trim();
  if (trimmedCaption) return trimmedCaption;
  const path = normalizedMediaPath(url).replace(/\/+$/u, "");
  const segment = path.slice(path.lastIndexOf("/") + 1).trim();
  return segment || "Media";
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/**
 * Renders specialized Markdown media nodes when the destination is a pending AI generation
 * directive (`knovum-gen://image|video?...`), a native web video URL, or a native web audio URL.
 * Returns `undefined` for ordinary images so markdown-it renders a standard `<img>`.
 */
export function renderMarkdownMediaHtml(src: string, alt: string): string | undefined {
  const caption = alt.trim();
  const figcaption = caption ? `<figcaption>${escapeHtml(caption)}</figcaption>` : "";
  const pending = parsePendingMediaDirective(src);
  if (pending) {
    return `<figure class="ui-md-media-pending" data-media-kind="${pending.kind}"><div class="ui-md-media-shimmer" aria-hidden="true"></div>${figcaption}</figure>`;
  }
  if (isVideoMediaUrl(src)) {
    return `<figure class="ui-md-video"><video controls playsinline preload="metadata" src="${escapeHtml(src)}"></video>${figcaption}</figure>`;
  }
  if (isAudioMediaUrl(src)) {
    return `<figure class="ui-md-audio"><audio controls preload="metadata" src="${escapeHtml(src)}"></audio>${figcaption}</figure>`;
  }
  return undefined;
}
