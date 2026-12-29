import {
  effectivePlatformLimits,
  type PlatformContentCapabilities,
  type PlatformDestinationSpec,
  X_PREMIUM_MAX_CHARS,
  type XComposeOptions,
} from "./destination-spec";

const LINK_POLICY_HINTS: Record<PlatformContentCapabilities["externalLinks"], string> = {
  strip_url: "Links: NO raw URLs or off-platform funneling",
  footnotes: "Links: inline Markdown links (auto-converted to end footnotes)",
  inline: "Links: inline links allowed only when verified in sources",
};

const X_THREAD_GUIDE =
  "X (Twitter) multi-post thread. Tweet 1 must work completely standalone—lead with the sharpest concrete claim, contrast, or number from the source (never 'Here is a thread' or '1/10'). Give each post one distinct point, tight cadence, and a clean closing insight.";

const X_PREMIUM_SINGLE_GUIDE = `X Premium long-form single post (up to ${X_PREMIUM_MAX_CHARS.toLocaleString("en-US")} chars). Lead with the sharpest concrete claim or number above the fold, use crisp short paragraphs and natural whitespace for scannability, and end with a tight takeaway.`;

function formatCapabilityConstraints(
  spec: PlatformDestinationSpec,
  capabilities: PlatformContentCapabilities,
): string[] {
  const items = [
    capabilities.math === "latex"
      ? "Math: native LaTeX ($...$ / $$...$$)"
      : "Math: human-readable Unicode only (never raw LaTeX)",
    capabilities.diagrams === "native"
      ? "Diagrams: native ```mermaid allowed"
      : "Diagrams: never output raw ```mermaid code blocks",
    LINK_POLICY_HINTS[capabilities.externalLinks],
  ];
  if (spec.richFormat === "plain_text") {
    items.unshift(
      "Plain text strictly: NEVER output Markdown syntax (no **bold**, ## headings, --- dividers, or ``` fences)",
    );
  }
  return items;
}

function formatBodyLimit(spec: PlatformDestinationSpec, maxBodyChars: number): string {
  if (!spec.weightedCjk) return `Body <= ${maxBodyChars} chars`;
  const urlSuffix = spec.urlWeight ? `, URL=${spec.urlWeight}` : "";
  return `Body <= ${maxBodyChars} chars (CJK=2${urlSuffix})`;
}

function formatXFormatConstraint(xOptions: XComposeOptions | undefined, maxBodyChars: number): string {
  if (xOptions?.format === "thread") {
    return `X Thread: populate ===THREAD=== with 2 to 5 standalone posts (each <= ${maxBodyChars} weighted chars) separated by a line containing exactly ---TWEET--- (never use --- as a separator)`;
  }
  return `X single post: populate ===BODY=== ONLY (<= ${maxBodyChars} weighted chars) and leave ===THREAD=== empty (do NOT split into a thread)`;
}

function formatPlatformLimits(
  spec: PlatformDestinationSpec,
  effective: { readonly maxBodyChars: number; readonly supportsThread: boolean },
  xOptions?: XComposeOptions,
): string[] {
  const limits = [
    `Format: ${spec.richFormat}`,
    spec.supportsTitle && spec.maxTitleChars > 0
      ? `Title <= ${spec.maxTitleChars} chars`
      : "No separate title",
    formatBodyLimit(spec, effective.maxBodyChars),
    spec.maxTags > 0 ? `Tags <= ${spec.maxTags}` : "No hashtags",
  ];
  if (spec.supportsDigest && spec.maxDigestChars > 0) limits.push(`Digest <= ${spec.maxDigestChars} chars`);
  if (spec.id === "x") {
    limits.push(formatXFormatConstraint(xOptions, effective.maxBodyChars));
  } else if (effective.supportsThread) {
    limits.push(
      "Thread: populate ===THREAD=== with posts separated by a line containing exactly ---TWEET---",
    );
  }
  return limits;
}

function resolveBaseGuide(spec: PlatformDestinationSpec, xOptions?: XComposeOptions): string {
  if (spec.id !== "x") return spec.promptGuide;
  if (xOptions?.format === "thread") return X_THREAD_GUIDE;
  if (xOptions?.tier === "premium") return X_PREMIUM_SINGLE_GUIDE;
  return spec.promptGuide;
}

/**
 * Compiles the authoritative platform contract + viral editorial playbook passed to the LLM,
 * keeping hard validation limits and capability rules derived from a single source of truth.
 */
export function buildPlatformPromptGuide(spec: PlatformDestinationSpec, xOptions?: XComposeOptions): string {
  const effective = effectivePlatformLimits(spec, xOptions);
  const constraints = [
    ...formatPlatformLimits(spec, effective, xOptions),
    ...formatCapabilityConstraints(spec, spec.capabilities),
  ];
  return `${resolveBaseGuide(spec, xOptions)}\n\nHARD PLATFORM CONSTRAINTS:\n- ${constraints.join("\n- ")}`;
}
