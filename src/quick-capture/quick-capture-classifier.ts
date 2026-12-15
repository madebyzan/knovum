import type { CaptureContent } from "../shared/contracts/generated/spaces/CaptureContent";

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

const CODE_SIGNAL_PATTERNS: readonly RegExp[] = [
  /^\s*(import|export|const|let|var|function|class|interface|type)\s+/m,
  /^\s*(pub\s+)?(fn|struct|enum|impl|trait|use|mod)\s+/m,
  /^\s*(def|class|from\s+\S+\s+import|async\s+def)\s+/m,
  /^\s*(SELECT|INSERT|UPDATE|DELETE|CREATE\s+TABLE)\s+/im,
  /=>\s*\{/,
  /;\s*$/m,
];

export function extractInlineTags(raw: string): ParsedInlineTags {
  const seen = new Set<string>();
  const tags: string[] = [];
  const cleaned = raw.replace(INLINE_TAG_RE, (fullMatch, prefix: string, tag: string) => {
    // Preserve Markdown headings like "# Title" (whitespace follows #) and hex colors like "#fff"
    if (/^[0-9a-f]{3,8}$/i.test(tag)) {
      return fullMatch;
    }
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
  const match = URL_IN_TEXT_RE.exec(trimmed);
  return match?.[0];
}

export function detectCodeLanguage(code: string): string {
  if (/^\s*(pub\s+)?(fn|struct|enum|impl|use\s+crate::)/m.test(code)) return "rust";
  if (/^\s*(def|from\s+\S+\s+import|async\s+def)\s+/m.test(code)) return "python";
  if (/^\s*(SELECT|INSERT|UPDATE|DELETE|CREATE\s+TABLE)\s+/im.test(code)) return "sql";
  if (/:\s*(string|number|boolean|readonly|Record<|Promise<)/m.test(code) || /^\s*interface\s+/m.test(code)) {
    return "typescript";
  }
  if (/^\s*(import|export|const|function|class)\s+/m.test(code)) return "javascript";
  if (/^\s*<(!DOCTYPE|html|div|template|script)/im.test(code)) return "html";
  if (/^\s*\{[\s\S]*"[^"]+"\s*:/m.test(code)) return "json";
  return "plaintext";
}

function looksLikeCode(text: string): boolean {
  const lines = text.split("\n");
  if (lines.length < 2) return false;
  let score = 0;
  for (const pattern of CODE_SIGNAL_PATTERNS) {
    if (pattern.test(text)) score += 1;
  }
  const indentedLines = lines.filter((line) => /^( {2,}|\t)/.test(line)).length;
  if (indentedLines >= 2) score += 1;
  return score >= 2;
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
    const lang = (fenced[1] ?? "").trim() || detectCodeLanguage(fenced[2] ?? "");
    return { type: "code", code: fenced[2] ?? "", language: lang };
  }
  if (looksLikeCode(trimmed)) {
    return { type: "code", code: trimmed, language: detectCodeLanguage(trimmed) };
  }
  if (trimmed.startsWith("> ")) {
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
  const hasMarkdown = /(^#{1,6}\s|^[-*+]\s|\*\*|__|\[[^\]]+\]\([^)]+\)|`[^`]+`)/m.test(trimmed);
  return { type: "note", text: trimmed, markdown: hasMarkdown };
}

export function fileNameFromPath(filePath: string): string {
  const normalized = filePath.replace(/\\/g, "/");
  const lastSlash = normalized.lastIndexOf("/");
  return lastSlash >= 0 ? normalized.slice(lastSlash + 1) : normalized;
}
