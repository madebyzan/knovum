import type { AiModelSettings } from "../../../foundation/ai/schema/model-settings";
import type { TaskTarget } from "../../../shared/contracts/generated/ai/TaskTarget";
import type { TranslationTarget } from "../ai/translation";
import { hasDerivableKnowledge } from "../derivation/catalog/source-capability";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import type { SpaceNodeKind, SpaceNodePayload } from "../model/nodes/node-payload";

export type TranslationPrivacyKind = "local" | "cloud" | "agent" | "unconfigured";

export interface TranslationPrivacyInfo {
  readonly kind: TranslationPrivacyKind;
  readonly providerLabel: string | undefined;
}

const LOCAL_PROVIDERS = new Set(["ollama", "lm-studio"]);
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const IN_PLACE_KINDS = new Set<SpaceNodeKind>(["markdown", "note", "text"]);

function hasNonEmptyText(value: string | undefined): boolean {
  return Boolean(value?.trim());
}

type KindCapability<K extends SpaceNodeKind> = {
  canTranslate: (data: Extract<SpaceNodePayload, { kind: K }>) => boolean;
  sample: (data: Extract<SpaceNodePayload, { kind: K }>) => string;
};

const TRANSLATABLE_BY_KIND: { [K in SpaceNodeKind]?: KindCapability<K> } = {
  markdown: {
    canTranslate: (data) => hasNonEmptyText(data.text),
    sample: (data) => data.text,
  },
  note: {
    canTranslate: (data) => hasNonEmptyText(data.plainText) || Boolean(data.tiptapContent?.content?.length),
    sample: (data) => data.plainText,
  },
  text: {
    canTranslate: (data) => hasNonEmptyText(data.plainText) || Boolean(data.tiptapContent?.content?.length),
    sample: (data) => data.plainText,
  },
  website: {
    canTranslate: (data) =>
      Boolean(data.websiteSections?.some((section) => hasNonEmptyText(section.text))) ||
      hasNonEmptyText(data.contentPreview) ||
      hasNonEmptyText(data.description),
    sample: (data) =>
      data.websiteSections?.map((section) => section.text).join(" ") ||
      data.contentPreview ||
      data.description ||
      data.title,
  },
  file: {
    canTranslate: (data) =>
      !data.processingState &&
      (hasNonEmptyText(data.extractedText) ||
        hasNonEmptyText(data.previewText) ||
        hasDerivableKnowledge(data)),
    sample: (data) => data.extractedText || data.previewText || data.title,
  },
  object: {
    canTranslate: (data) => hasNonEmptyText(data.summary),
    sample: (data) => data.summary || data.title,
  },
};

function capabilityFor(data: SpaceNodePayload): KindCapability<SpaceNodeKind> | undefined {
  return TRANSLATABLE_BY_KIND[data.kind] as KindCapability<SpaceNodeKind> | undefined;
}

/** Whether `node` carries translatable document or prose content. */
export function isTranslatableNode(node: SpaceCanvasNode | undefined): boolean {
  if (!node) return false;
  return capabilityFor(node.data)?.canTranslate(node.data) ?? false;
}

/** Only editable rich-text and Markdown nodes allow previewed, undoable in-place replacement. */
export function supportsInPlaceTranslationReplace(node: SpaceCanvasNode | undefined): boolean {
  return Boolean(node && IN_PLACE_KINDS.has(node.data.kind));
}

function countMatches(text: string, pattern: RegExp): number {
  return text.match(pattern)?.length ?? 0;
}

const SCRIPT_RULES: readonly {
  target: TranslationTarget;
  pattern: RegExp;
  min: number;
  latinFactor?: number;
}[] = [
  { target: "ja", pattern: /[\p{Script=Hiragana}\p{Script=Katakana}]/gu, min: 4 },
  { target: "ko", pattern: /\p{Script=Hangul}/gu, min: 4 },
  { target: "zh-CN", pattern: /\p{Script=Han}/gu, min: 6, latinFactor: 3 },
  { target: "ru", pattern: /\p{Script=Cyrillic}/gu, min: 8, latinFactor: 1 },
  { target: "ar", pattern: /\p{Script=Arabic}/gu, min: 8, latinFactor: 1 },
];

/** Lightweight script heuristic for instant UI detection before calling the translation model. */
export function detectNodeSourceLanguage(node: SpaceCanvasNode | undefined): TranslationTarget | undefined {
  if (!node) return undefined;
  const sample = (capabilityFor(node.data)?.sample(node.data) ?? node.data.title).slice(0, 4000);
  const latin = countMatches(sample, /[A-Za-z]/gu);
  for (const rule of SCRIPT_RULES) {
    const count = countMatches(sample, rule.pattern);
    if (count >= rule.min && (!rule.latinFactor || count * rule.latinFactor >= latin)) {
      return rule.target;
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

function isLoopbackUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    return LOOPBACK_HOSTS.has(new URL(url).hostname.toLowerCase());
  } catch {
    return false;
  }
}

/** Classifies whether the active translation target runs locally or sends content to a cloud service. */
export function classifyTranslationTargetPrivacy(
  settings: AiModelSettings,
  target: TaskTarget | undefined,
): TranslationPrivacyInfo {
  if (!target) return { kind: "unconfigured", providerLabel: undefined };
  if (target.type === "agent") return { kind: "agent", providerLabel: target.runtimeKind };
  const connection = settings.connections.find((item) => item.id === target.connectionId);
  if (!connection) return { kind: "cloud", providerLabel: target.modelId };
  const isLocal = LOCAL_PROVIDERS.has(connection.provider) || isLoopbackUrl(connection.baseUrl);
  return {
    kind: isLocal ? "local" : "cloud",
    providerLabel: connection.name || connection.provider,
  };
}
