import type { TranslationTarget } from "../ai/translation";
import { hasDerivableKnowledge } from "../derivation/catalog/source-capability";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import type { SpaceNodeKind, SpaceNodePayload } from "../model/nodes/node-payload";

function hasNonEmptyText(value: string | undefined): boolean {
  return Boolean(value?.trim());
}

type NodeTranslationCapability<K extends SpaceNodeKind> = {
  canTranslate: (payload: Extract<SpaceNodePayload, { kind: K }>) => boolean;
  extractLanguageSample: (payload: Extract<SpaceNodePayload, { kind: K }>) => string;
};

const TRANSLATABLE_BY_KIND: { [K in SpaceNodeKind]?: NodeTranslationCapability<K> } = {
  markdown: {
    canTranslate: (payload) => hasNonEmptyText(payload.text),
    extractLanguageSample: (payload) => payload.text,
  },
  note: {
    canTranslate: (payload) =>
      hasNonEmptyText(payload.plainText) || Boolean(payload.tiptapContent?.content?.length),
    extractLanguageSample: (payload) => payload.plainText,
  },
  text: {
    canTranslate: (payload) =>
      hasNonEmptyText(payload.plainText) || Boolean(payload.tiptapContent?.content?.length),
    extractLanguageSample: (payload) => payload.plainText,
  },
  website: {
    canTranslate: (payload) =>
      Boolean(payload.websiteSections?.some((section) => hasNonEmptyText(section.text))) ||
      hasNonEmptyText(payload.contentPreview) ||
      hasNonEmptyText(payload.description),
    extractLanguageSample: (payload) =>
      payload.websiteSections?.map((section) => section.text).join(" ") ||
      payload.contentPreview ||
      payload.description ||
      payload.title,
  },
  file: {
    canTranslate: (payload) =>
      !payload.processingState &&
      (hasNonEmptyText(payload.extractedText) ||
        hasNonEmptyText(payload.previewText) ||
        hasDerivableKnowledge(payload)),
    extractLanguageSample: (payload) => payload.extractedText || payload.previewText || payload.title,
  },
  object: {
    canTranslate: (payload) => hasNonEmptyText(payload.summary),
    extractLanguageSample: (payload) => payload.summary || payload.title,
  },
};

function capabilityFor(payload: SpaceNodePayload): NodeTranslationCapability<SpaceNodeKind> | undefined {
  return TRANSLATABLE_BY_KIND[payload.kind] as NodeTranslationCapability<SpaceNodeKind> | undefined;
}

/** Whether `node` carries translatable document or prose content. */
export function isTranslatableNode(node: SpaceCanvasNode | undefined): boolean {
  if (!node) return false;
  return capabilityFor(node.data)?.canTranslate(node.data) ?? false;
}

function countMatches(text: string, pattern: RegExp): number {
  return text.match(pattern)?.length ?? 0;
}

const SCRIPT_RULES: readonly {
  language: TranslationTarget;
  pattern: RegExp;
  minMatches: number;
  latinFactor?: number;
}[] = [
  { language: "ja", pattern: /[\p{Script=Hiragana}\p{Script=Katakana}]/gu, minMatches: 4 },
  { language: "ko", pattern: /\p{Script=Hangul}/gu, minMatches: 4 },
  { language: "zh-CN", pattern: /\p{Script=Han}/gu, minMatches: 6, latinFactor: 3 },
  { language: "ru", pattern: /\p{Script=Cyrillic}/gu, minMatches: 8, latinFactor: 1 },
  { language: "ar", pattern: /\p{Script=Arabic}/gu, minMatches: 8, latinFactor: 1 },
];

/** Lightweight script heuristic for prioritizing the most likely target language first. */
export function detectNodeSourceLanguage(node: SpaceCanvasNode | undefined): TranslationTarget | undefined {
  if (!node) return undefined;
  const sample = (capabilityFor(node.data)?.extractLanguageSample(node.data) ?? node.data.title).slice(
    0,
    4000,
  );
  const latin = countMatches(sample, /[A-Za-z]/gu);
  for (const rule of SCRIPT_RULES) {
    const count = countMatches(sample, rule.pattern);
    if (count >= rule.minMatches && (!rule.latinFactor || count * rule.latinFactor >= latin)) {
      return rule.language;
    }
  }
  return latin >= 12 ? "en" : undefined;
}

const LOCALE_PREFIX_TARGET: readonly [prefix: string, target: TranslationTarget][] = [
  ["zh-TW", "zh-TW"],
  ["zh", "zh-CN"],
  ["ja", "ja"],
  ["ko", "ko"],
];

/** Suggests a natural target language distinct from the detected source language. */
export function suggestTargetLanguage(
  detectedSource: TranslationTarget | undefined,
  appLocale: string,
): TranslationTarget {
  const normalizedLocale = LOCALE_PREFIX_TARGET.find(([prefix]) => appLocale.startsWith(prefix))?.[1] ?? "en";
  if (!detectedSource || detectedSource !== normalizedLocale) return normalizedLocale;
  return detectedSource === "en" ? "zh-CN" : "en";
}
