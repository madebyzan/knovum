import type { PlatformContentCapabilities, PlatformDestinationSpec } from "./destination-spec";

const LINK_POLICY_HINTS: Record<PlatformContentCapabilities["externalLinks"], string> = {
  strip_url: "Links: NO raw URLs or off-platform funneling",
  footnotes: "Links: inline Markdown links (auto-converted to end footnotes)",
  inline: "Links: inline links allowed only when verified in sources",
};

function formatCapabilityConstraints(capabilities: PlatformContentCapabilities): string[] {
  return [
    capabilities.math === "latex"
      ? "Math: native LaTeX ($...$ / $$...$$)"
      : "Math: human-readable Unicode only (never raw LaTeX)",
    capabilities.diagrams === "native"
      ? "Diagrams: native ```mermaid allowed"
      : "Diagrams: never output raw ```mermaid code blocks",
    LINK_POLICY_HINTS[capabilities.externalLinks],
  ];
}

/**
 * Compiles the authoritative platform contract + viral editorial playbook passed to the LLM,
 * keeping hard validation limits and capability rules derived from a single source of truth.
 */
export function buildPlatformPromptGuide(spec: PlatformDestinationSpec): string {
  const limits: string[] = [
    `Format: ${spec.richFormat}`,
    spec.supportsTitle && spec.maxTitleChars > 0
      ? `Title <= ${spec.maxTitleChars} chars`
      : "No separate title",
    `Body <= ${spec.maxBodyChars} chars${spec.weightedCjk ? ` (CJK=2${spec.urlWeight ? `, URL=${spec.urlWeight}` : ""})` : ""}`,
    spec.maxTags > 0 ? `Tags <= ${spec.maxTags}` : "No hashtags",
  ];
  if (spec.supportsDigest && spec.maxDigestChars > 0) limits.push(`Digest <= ${spec.maxDigestChars} chars`);
  if (spec.supportsThread) limits.push("Thread: populate ===THREAD=== (separated by ---TWEET---)");
  const constraints = [...limits, ...formatCapabilityConstraints(spec.capabilities)];
  return `${spec.promptGuide}\n\nHARD PLATFORM CONSTRAINTS:\n- ${constraints.join("\n- ")}`;
}
