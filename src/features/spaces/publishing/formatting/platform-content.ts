import type { PublishSourceCitation } from "../../../../shared/contracts/generated/spaces/PublishSourceCitation";
import type { PlatformContentCapabilities, PlatformDestinationSpec } from "../destinations/destination-spec";
import { convertLatexMathToUnicode } from "./latex-to-unicode";
import { markdownToCleanPlainText } from "./plain-text";
import {
  CALLOUT_HEADER_RE,
  CODE_SEGMENT_RE,
  DIAGRAM_CODE_LANGS,
  FENCED_CODE_RE,
  HORIZONTAL_RULE_RE,
  sanitizeKnovumMarkdownForPublish,
} from "./publish-markdown";

function appendMarkdownCitations(
  markdown: string,
  citations: readonly PublishSourceCitation[],
  headingLabel: string,
): string {
  if (citations.length === 0) return markdown.trim();
  const lines = citations.map((cite, idx) =>
    cite.url ? `${idx + 1}. [${cite.label}](${cite.url})` : `${idx + 1}. ${cite.label}`,
  );
  return `${markdown.trim()}\n\n---\n\n### ${headingLabel}\n\n${lines.join("\n")}`;
}

function adaptProseForCapabilities(prose: string, capabilities: PlatformContentCapabilities): string {
  let out = prose;
  if (capabilities.callouts === "blockquote") out = out.replace(CALLOUT_HEADER_RE, "");
  if (capabilities.horizontalRules === "strip") out = out.replace(HORIZONTAL_RULE_RE, "");
  return out;
}

/**
 * Adapts Knovum-sanitized Markdown to a target platform's declared capability matrix
 * (diagrams, code blocks, callouts, horizontal rules, external links, and LaTeX math).
 */
export function adaptMarkdownForCapabilities(
  rawMarkdown: string,
  capabilities: PlatformContentCapabilities,
): string {
  const withCodePolicy = sanitizeKnovumMarkdownForPublish(rawMarkdown).replace(
    FENCED_CODE_RE,
    (full, rawLang: string) => {
      const lang = rawLang.trim().toLowerCase();
      if (capabilities.codeBlocks === "strip") return "";
      if (capabilities.diagrams === "rasterize" && DIAGRAM_CODE_LANGS.has(lang)) return "";
      return full;
    },
  );
  let out = withCodePolicy
    .split(CODE_SEGMENT_RE)
    .map((segment) => (segment.startsWith("`") ? segment : adaptProseForCapabilities(segment, capabilities)))
    .join("");
  if (capabilities.math === "unicode") out = convertLatexMathToUnicode(out);
  return out.replace(/\n{3,}/gu, "\n\n").trim();
}

/** Extracts the initial editable body strictly according to a platform's destination spec. */
export function extractPlatformInitialBody(rawMarkdown: string, spec: PlatformDestinationSpec): string {
  if (spec.richFormat === "plain_text") {
    return markdownToCleanPlainText(rawMarkdown, [], spec.capabilities);
  }
  return adaptMarkdownForCapabilities(rawMarkdown, spec.capabilities);
}

/** Compiles clean plain text for a specific platform using its own capability profile. */
export function compilePlatformPlainText(
  bodyMarkdown: string,
  spec: PlatformDestinationSpec,
  citations: readonly PublishSourceCitation[] = [],
): string {
  return markdownToCleanPlainText(bodyMarkdown, citations, spec.capabilities);
}

/** Compiles platform-adapted Markdown (stripping unsupported blocks & appending citations). */
export function compilePlatformMarkdown(
  bodyMarkdown: string,
  spec: PlatformDestinationSpec,
  citations: readonly PublishSourceCitation[],
  citationsHeading: string,
): string {
  const adapted = adaptMarkdownForCapabilities(bodyMarkdown, spec.capabilities);
  if (spec.capabilities.externalLinks === "strip_url") return adapted;
  return appendMarkdownCitations(adapted, citations, citationsHeading);
}
