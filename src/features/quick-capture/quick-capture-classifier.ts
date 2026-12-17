import type { CaptureContent } from "../../shared/contracts/generated/spaces/CaptureContent";

export type DetectedCaptureKind = "note" | "webpage" | "code" | "selection" | "image" | "file";

export interface AttachedImageDraft {
  readonly base64Data: string;
  readonly contentType: string;
  readonly fileName: string;
  readonly width?: number | undefined;
  readonly height?: number | undefined;
}

export interface AttachedFileDraft {
  readonly filePath: string;
  readonly fileName: string;
}

export interface ParsedInlineTags {
  readonly tags: string[];
  readonly cleanedText: string;
}

const SINGLE_URL_RE = /^https?:\/\/[^\s<>"{}|\\^`[\]]+$/i;
const URL_IN_TEXT_RE = /https?:\/\/[^\s<>"{}|\\^`[\]]+/i;
const FENCED_CODE_RE = /^```([a-z0-9_+#.-]*)\s*\n([\s\S]*?)\n```$/i;
const INLINE_TAG_RE = /(^|\s)#([\p{L}\p{N}][\p{L}\p{N}_/-]{0,31})(?=\s|$)/gu;
const HEX_COLOR_RE = /^[0-9a-f]{3,8}$/i;
const MARKDOWN_SIGNAL_RE = /(^#{1,6}\s|^[-*+]\s|\*\*|__|\[[^\]]+\]\([^)]+\)|`[^`]+`)/m;

const CODE_SIGNAL_PATTERNS: readonly RegExp[] = [
  /^\s*(import|export|const|let|var|function|class|interface|type)\s+/m,
  /^\s*(pub\s+)?(fn|struct|enum|impl|trait|use|mod)\s+/m,
  /^\s*(def|class|from\s+\S+\s+import|async\s+def)\s+/m,
  /^\s*(SELECT|INSERT|UPDATE|DELETE|CREATE\s+TABLE)\s+/im,
  /=>\s*\{/,
  /;\s*$/m,
];

const CODE_LANGUAGE_RULES: readonly (readonly [string, RegExp])[] = [
  ["rust", /^\s*(pub\s+)?(fn|struct|enum|impl|use\s+crate::)/m],
  ["python", /^\s*(def|from\s+\S+\s+import|async\s+def)\s+/m],
  ["sql", /^\s*(SELECT|INSERT|UPDATE|DELETE|CREATE\s+TABLE)\s+/im],
  ["typescript", /(:\s*(string|number|boolean|readonly|Record<|Promise<)|^\s*interface\s+)/m],
  ["javascript", /^\s*(import|export|const|function|class)\s+/m],
  ["html", /^\s*<(!DOCTYPE|html|div|template|script)/im],
  ["json", /^\s*\{[\s\S]*"[^"]+"\s*:/m],
];

export function extractInlineTags(raw: string): ParsedInlineTags {
  const seen = new Set<string>();
  const tags: string[] = [];
  const cleaned = raw.replace(INLINE_TAG_RE, (fullMatch, prefix: string, tag: string) => {
    if (HEX_COLOR_RE.test(tag)) return fullMatch;
    const normalized = tag.trim().toLowerCase();
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      tags.push(normalized);
    }
    return prefix;
  });
  return {
    tags,
    cleanedText: cleaned.replace(/[ \t]{2,}/g, " ").trim(),
  };
}

export function extractPrimaryUrl(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (SINGLE_URL_RE.test(trimmed)) return trimmed;
  return URL_IN_TEXT_RE.exec(trimmed)?.[0];
}

export function detectCodeLanguage(code: string): string {
  for (const [language, pattern] of CODE_LANGUAGE_RULES) {
    if (pattern.test(code)) return language;
  }
  return "plaintext";
}

function looksLikeCode(text: string): boolean {
  const lines = text.split("\n");
  if (lines.length < 2) return false;
  let score = CODE_SIGNAL_PATTERNS.reduce((acc, pattern) => acc + (pattern.test(text) ? 1 : 0), 0);
  if (lines.filter((line) => /^( {2,}|\t)/.test(line)).length >= 2) score += 1;
  return score >= 2;
}

function buildQuoteSelection(trimmed: string, sourceApp?: string): CaptureContent {
  const quoted = trimmed
    .split("\n")
    .map((line) => line.replace(/^>\s?/, ""))
    .join("\n")
    .trim();
  return {
    type: "selection",
    text: quoted || trimmed,
    sourceTitle: sourceApp ?? null,
  };
}

export function detectCaptureKind(
  rawText: string,
  attachedImage: AttachedImageDraft | undefined,
  attachedFiles: readonly AttachedFileDraft[],
): DetectedCaptureKind {
  if (attachedFiles.length > 0) return "file";
  if (attachedImage) return "image";
  const trimmed = rawText.trim();
  if (!trimmed) return "note";
  if (SINGLE_URL_RE.test(trimmed)) return "webpage";
  if (FENCED_CODE_RE.test(trimmed) || looksLikeCode(trimmed)) return "code";
  if (trimmed.startsWith("> ")) return "selection";
  return "note";
}

export function buildCaptureContent(rawText: string, sourceApp?: string): CaptureContent {
  const trimmed = rawText.trim();
  if (SINGLE_URL_RE.test(trimmed)) {
    return { type: "webpage", url: trimmed };
  }
  const fenced = FENCED_CODE_RE.exec(trimmed);
  if (fenced) {
    const body = fenced[2] ?? "";
    const lang = (fenced[1] ?? "").trim() || detectCodeLanguage(body);
    return { type: "code", code: body, language: lang };
  }
  if (looksLikeCode(trimmed)) {
    return { type: "code", code: trimmed, language: detectCodeLanguage(trimmed) };
  }
  if (trimmed.startsWith("> ")) {
    return buildQuoteSelection(trimmed, sourceApp);
  }
  return { type: "note", text: trimmed, markdown: MARKDOWN_SIGNAL_RE.test(trimmed) };
}

export function fileNameFromPath(filePath: string): string {
  const normalized = filePath.replace(/\\/g, "/");
  const lastSlash = normalized.lastIndexOf("/");
  return lastSlash >= 0 ? normalized.slice(lastSlash + 1) : normalized;
}
