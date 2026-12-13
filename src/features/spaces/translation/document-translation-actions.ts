import { MarkdownManager } from "@tiptap/markdown";
import { toast } from "vue-sonner";

import { admitAiRequirements } from "../../../foundation/ai/ai-readiness-admission";
import { getErrorMessage } from "../../../foundation/errors/error-format";
import { i18n } from "../../../foundation/i18n/instance";
import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import type { TaskTarget } from "../../../shared/contracts/generated/ai/TaskTarget";
import type { DocumentOutputFormat } from "../../../shared/contracts/generated/spaces/DocumentOutputFormat";
import type { TranslationTarget } from "../ai/translation";
import { creationSources } from "../derivation/catalog/creation-source";
import { startDerivationAction } from "../derivation/start-action";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import type { SpaceNodePayload } from "../model/nodes/node-payload";
import { tiptapContentSchema } from "../model/nodes/schema/content";
import { createRichTextSchemaExtensions } from "../rich-text/tiptap-schema";
import { useSpaceStore } from "../session/space-store";

export interface TranslateCopyOptions {
  readonly node: SpaceCanvasNode;
  readonly targetLanguage: TranslationTarget;
  readonly sourceLanguage?: TranslationTarget | "auto" | undefined;
  readonly outputFormat: DocumentOutputFormat;
  readonly preserveTargetLanguageSegments: boolean;
  readonly target?: TaskTarget | undefined;
}

export interface TranslateNodePreviewInput {
  readonly jobId: string;
  readonly spaceId: string;
  readonly nodeId: string;
  readonly targetLanguage: TranslationTarget;
  readonly sourceLanguage?: TranslationTarget | "auto" | undefined;
  readonly preserveTargetLanguageSegments: boolean;
  readonly target?: TaskTarget | undefined;
}

export interface TranslateNodePreviewResult {
  readonly detectedSourceLanguage?: string | null;
  readonly translatedTitle: string;
  readonly translatedMarkdown: string;
  readonly warnings: readonly string[];
}

let sharedMarkdownManager: MarkdownManager | undefined;

function getMarkdownManager(): MarkdownManager {
  if (!sharedMarkdownManager) {
    sharedMarkdownManager = new MarkdownManager({
      extensions: createRichTextSchemaExtensions({ includeColor: false, interactiveSurface: false }),
    });
  }
  return sharedMarkdownManager;
}

function stripMarkdownToPlainText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/gu, (block) => block.replace(/^```[^\n]*\n?|```$/gu, ""))
    .replace(/!\[([^\]]*)\]\([^)]+\)/gu, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/gu, "$1")
    .replace(/(^|\n)#{1,6}\s+/gu, "$1")
    .replace(/[*_~`]+/gu, "")
    .trim();
}

/** Starts a durable `translate-document` derivation that creates a linked translated copy beside the source. */
export async function startTranslatedDocumentCopy(options: TranslateCopyOptions) {
  const admitted = await admitAiRequirements([
    { kind: "routed", purpose: "translation", target: options.target },
  ]);
  if (!admitted) return undefined;
  const sources = creationSources([options.node]);
  if (!sources.length) {
    toast.error(i18n.global.t("spaces.translation.errors.noContent"));
    return undefined;
  }
  const sourceLanguage =
    options.sourceLanguage && options.sourceLanguage !== "auto" ? options.sourceLanguage : null;
  const parameters: Record<string, unknown> = {
    targetLanguage: options.targetLanguage,
    outputFormat: options.outputFormat,
    preserveTargetLanguageSegments: options.preserveTargetLanguageSegments,
    ...(sourceLanguage ? { sourceLanguage } : {}),
  };
  const label = i18n.global.t("spaces.translation.runTitle", { title: options.node.data.title });
  return startDerivationAction({
    actionId: "translate-document",
    sources,
    parameters,
    title: label,
    target: options.target,
  });
}

/** Generates a full structured translation preview before destructive in-place replacement. */
export async function previewNodeTranslation(
  input: TranslateNodePreviewInput,
): Promise<TranslateNodePreviewResult> {
  const admitted = await admitAiRequirements([
    { kind: "routed", purpose: "translation", target: input.target },
  ]);
  if (!admitted) {
    throw new Error(i18n.global.t("spaces.translation.errors.unavailable"));
  }
  const sourceLanguage =
    input.sourceLanguage && input.sourceLanguage !== "auto" ? input.sourceLanguage : null;
  return invokeCommand<TranslateNodePreviewResult>("plugin:spaces|translate_node_preview", {
    request: {
      jobId: input.jobId,
      spaceId: input.spaceId,
      nodeId: input.nodeId,
      targetLanguage: input.targetLanguage,
      sourceLanguage,
      preserveTargetLanguageSegments: input.preserveTargetLanguageSegments,
      target: input.target ?? null,
    },
  });
}

export async function cancelNodeTranslationPreview(jobId: string): Promise<void> {
  await invokeCommand("plugin:spaces|cancel_node_translation_preview", { jobId });
}

function buildReplacedPayload(
  previous: SpaceNodePayload,
  preview: TranslateNodePreviewResult,
): SpaceNodePayload {
  const title = preview.translatedTitle.trim() || previous.title;
  if (previous.kind === "markdown") {
    const next = { ...previous, title, text: preview.translatedMarkdown };
    delete next.tiptapContent;
    return next;
  }
  if (previous.kind === "note" || previous.kind === "text") {
    const parsedDoc = tiptapContentSchema.parse(getMarkdownManager().parse(preview.translatedMarkdown));
    return {
      ...previous,
      title,
      tiptapContent: parsedDoc,
      plainText: stripMarkdownToPlainText(preview.translatedMarkdown),
    };
  }
  throw new Error("In-place replacement is only supported for Markdown, note, and text nodes");
}

/** Applies a confirmed in-place translation and surfaces an explicit one-click Undo toast. */
export async function applyInPlaceNodeTranslation(
  node: SpaceCanvasNode,
  preview: TranslateNodePreviewResult,
): Promise<void> {
  const store = useSpaceStore();
  const spaceId = store.activeSpaceId;
  if (!spaceId) return;
  const previousSnapshot = structuredClone(node.data);
  const nextPayload = buildReplacedPayload(previousSnapshot, preview);

  await store.saveNodeContent({
    id: node.id,
    expectedContent: previousSnapshot,
    data: nextPayload,
  });

  toast.success(i18n.global.t("spaces.translation.replace.applied"), {
    action: {
      label: i18n.global.t("common.undo"),
      onClick: () => {
        const live = store.nodes.find((candidate) => candidate.id === node.id);
        if (!live) return;
        void store
          .saveNodeContentForSpace(spaceId, {
            id: node.id,
            expectedContent: live.data,
            data: previousSnapshot,
          })
          .catch((error: unknown) => toast.error(getErrorMessage(error)));
      },
    },
  });
}
