import { getPlatformSpec } from "./destinations/catalog";
import {
  effectivePlatformLimits,
  type PlatformDestinationSpec,
  type XPostFormat,
} from "./destinations/destination-spec";
import type { PlatformDraftState } from "./draft-state";
import { compilePlatformPlainText, extractPlatformInitialBody } from "./formatting/platform-content";
import {
  hasStructuredSectionHeader,
  parseStructuredSocialPost,
  splitIntoThreadSegments,
} from "./formatting/thread-splitter";

function applyThreadToDraft(
  draft: PlatformDraftState,
  threadTexts: readonly string[],
  spec: PlatformDestinationSpec,
  finalize: boolean,
): void {
  const cleaned = threadTexts.map((text) => extractPlatformInitialBody(text, spec)).filter(Boolean);
  const effective = effectivePlatformLimits(spec, { tier: draft.xAccountTier, format: draft.xPostFormat });
  if (!effective.supportsThread) {
    if (!draft.bodyMarkdown.trim() && cleaned.length > 0) {
      draft.bodyMarkdown = cleaned.join("\n\n");
    }
    draft.threadItems = [];
    return;
  }
  if (cleaned.length > 0) {
    draft.threadItems = cleaned.map((text, idx) => ({ id: `seg-${idx + 1}`, text, assetIds: [] }));
    draft.bodyMarkdown = cleaned.join("\n\n");
  } else if (finalize) {
    draft.threadItems = splitIntoThreadSegments(compilePlatformPlainText(draft.bodyMarkdown, spec), {
      maxWeightedChars: effective.maxBodyChars,
      includeNumbering: false,
    });
    draft.bodyMarkdown = draft.threadItems.map((s) => s.text).join("\n\n");
  }
}

function applyParsedPostToDraft(
  draft: PlatformDraftState,
  parsed: ReturnType<typeof parseStructuredSocialPost>,
  finalize: boolean,
): void {
  const spec = getPlatformSpec(draft.platformId);
  if (parsed.title && spec.supportsTitle) draft.title = parsed.title;
  if (parsed.subtitle) draft.subtitle = parsed.subtitle;
  if (parsed.digest && spec.supportsDigest) draft.digest = parsed.digest;
  if (parsed.bodyMarkdown) draft.bodyMarkdown = extractPlatformInitialBody(parsed.bodyMarkdown, spec);
  if (parsed.tags.length > 0) draft.tags = spec.maxTags > 0 ? parsed.tags.slice(0, spec.maxTags) : [];
  applyThreadToDraft(draft, parsed.threadTexts, spec, finalize);
  if (finalize) Object.assign(draft, { userEdited: true, bodyEdited: true, aiGenerated: true });
}

export function applyStreamingPreviewToDraft(draft: PlatformDraftState, partialOutput: string): void {
  if (!hasStructuredSectionHeader(partialOutput)) return;
  applyParsedPostToDraft(draft, parseStructuredSocialPost(partialOutput), false);
}

export function applyGeneratedTextToDraft(draft: PlatformDraftState, rawOutput: string): void {
  applyParsedPostToDraft(draft, parseStructuredSocialPost(rawOutput), true);
}

export function switchXDraftPostFormat(draft: PlatformDraftState, format: XPostFormat): void {
  if (draft.xPostFormat === format) return;
  if (format === "thread") {
    if (draft.threadItems.length === 0) {
      const seed = (draft.bodyMarkdown || draft.title).trim();
      const maxChars = effectivePlatformLimits(getPlatformSpec("x"), {
        tier: draft.xAccountTier,
        format: "thread",
      }).maxBodyChars;
      draft.threadItems = splitIntoThreadSegments(seed, {
        maxWeightedChars: maxChars,
        includeNumbering: false,
      });
    }
  } else if (draft.threadItems.length > 0) {
    draft.bodyMarkdown = draft.threadItems
      .map((s) => s.text.trim())
      .filter(Boolean)
      .join("\n\n");
    draft.threadItems = [];
  }
  draft.xPostFormat = format;
}
