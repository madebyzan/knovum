import { runStreamingAiCommand } from "../../../foundation/ai/ai-runtime";
import type { TaskStreamEvent } from "../../../shared/contracts/generated/ai/TaskStreamEvent";
import type { TaskTarget } from "../../../shared/contracts/generated/ai/TaskTarget";
import type { TranslationCommandRequest } from "../../../shared/contracts/generated/ai/TranslationCommandRequest";

export const TRANSLATION_TARGETS = [
  "zh-CN",
  "zh-TW",
  "en",
  "ja",
  "ko",
  "fr",
  "de",
  "es",
  "pt",
  "it",
  "ru",
  "ar",
] as const;

export type TranslationTarget = (typeof TRANSLATION_TARGETS)[number];

export const LABEL_KEY_BY_TRANSLATION_TARGET: Record<TranslationTarget, string> = {
  "zh-CN": "ai.languages.zhCn",
  "zh-TW": "ai.languages.zhTw",
  en: "ai.languages.en",
  ja: "ai.languages.ja",
  ko: "ai.languages.ko",
  fr: "ai.languages.fr",
  de: "ai.languages.de",
  es: "ai.languages.es",
  pt: "ai.languages.pt",
  it: "ai.languages.it",
  ru: "ai.languages.ru",
  ar: "ai.languages.ar",
};

export interface TranslationInput {
  text: string;
  target: TranslationTarget;
  executionTarget?: TaskTarget | undefined;
}

export async function translateTextStream(
  request: TranslationInput,
  jobId: string,
  onEvent: (event: TaskStreamEvent) => void,
  signal: AbortSignal,
): Promise<string> {
  signal.throwIfAborted();
  if (!request.text.trim()) return "";
  return runStreamingAiCommand<TranslationCommandRequest>({
    command: "plugin:ai|translate_text_stream",
    purpose: "translation",
    target: request.executionTarget,
    jobId,
    onEvent,
    signal,
    buildRequest: (executionTarget) => ({
      executionTarget,
      text: request.text,
      targetLanguage: request.target,
    }),
  });
}
