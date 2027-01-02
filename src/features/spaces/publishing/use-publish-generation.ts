import pLimit from "p-limit";
import { onScopeDispose, ref, type Ref } from "vue";

import { getErrorMessage } from "../../../foundation/errors/error-format";
import type { SocialPostLength } from "../../../shared/contracts/generated/ai/SocialPostLength";
import type { SocialPostTone } from "../../../shared/contracts/generated/ai/SocialPostTone";
import type { TaskTarget } from "../../../shared/contracts/generated/ai/TaskTarget";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import { getPlatformSpec } from "./destinations/catalog";
import { effectivePlatformLimits } from "./destinations/destination-spec";
import { buildPlatformPromptGuide } from "./destinations/prompt-guide";
import { applyGeneratedTextToDraft, applyStreamingPreviewToDraft } from "./draft-generation-apply";
import type { PlatformDraftState } from "./draft-state";
import { generateSocialPostStream } from "./publish-ipc";
import {
  buildAiSourceFragments,
  pickPrimaryVisualAssetPath,
  type SourceInclusionState,
} from "./source-inclusion";

function createStreamPreviewFlusher(draft: PlatformDraftState, signal: AbortSignal) {
  let streamed = "";
  let rafId: number | null = null;
  const cancel = () => {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  };
  const flush = () => {
    rafId = null;
    if (!signal.aborted && streamed) applyStreamingPreviewToDraft(draft, streamed);
  };
  return {
    cancel,
    pushDelta(text: string) {
      if (signal.aborted) return;
      streamed += text;
      if (rafId === null) rafId = requestAnimationFrame(flush);
    },
  };
}

/**
 * Only passes previousDraft when refining a user-edited body or explicit fix instruction;
 * on a fresh untouched draft, omitting it avoids anchoring the LLM to the raw source dump.
 */
function resolveRefineDraft(draft: PlatformDraftState, instructionOverride?: string): string | undefined {
  if (!draft.bodyEdited && !instructionOverride) return undefined;
  const spec = getPlatformSpec(draft.platformId);
  const xOptions = { tier: draft.xAccountTier, format: draft.xPostFormat };
  if (effectivePlatformLimits(spec, xOptions).supportsThread && draft.threadItems.length > 0) {
    const serialized = draft.threadItems
      .map((item) => item.text.trim())
      .filter(Boolean)
      .join("\n---TWEET---\n");
    if (serialized) return serialized;
  }
  return draft.bodyMarkdown.trim() || undefined;
}

function resolveGenerationFragments(
  sources: readonly SourceInclusionState[],
  draftTitle: string,
  effectiveInstruction: string,
) {
  const fragments = buildAiSourceFragments(sources);
  if (fragments.length === 0 && effectiveInstruction) {
    fragments.push({
      nodeId: "custom-instruction",
      title: draftTitle.trim() || "Draft",
      authorKind: "user_note",
      content: effectiveInstruction,
      citations: [],
    });
  }
  return fragments;
}

export function usePublishGeneration(options: {
  initialLocale: string;
  sources: Ref<SourceInclusionState[]>;
  ensureDraft: (platformId: SocialPlatformId) => PlatformDraftState;
  emptySourceMessage: () => string;
}) {
  const tone = ref<SocialPostTone>("insightful");
  const length = ref<SocialPostLength>("standard");
  const audience = ref("");
  const targetLanguage = ref(options.initialLocale || "zh-CN");
  const includeCitations = ref(true);
  const customInstruction = ref("");
  const aiTarget = ref<TaskTarget | undefined>(undefined);

  interface ActiveJob {
    jobId: string;
    controller: AbortController;
    cleanupOnCancel: () => void;
  }

  const activeJobs = new Map<SocialPlatformId, ActiveJob>();
  const generatingPlatforms = ref<SocialPlatformId[]>([]);
  const batchProgress = ref({ total: 0, completed: 0, active: false });
  let nextJobSeq = 0;
  let activeBatchSeq = 0;

  function syncGeneratingPlatforms() {
    generatingPlatforms.value = [...activeJobs.keys()];
  }

  function cancelGeneration(platformId: SocialPlatformId) {
    const running = activeJobs.get(platformId);
    if (!running) return;
    activeJobs.delete(platformId);
    syncGeneratingPlatforms();
    running.controller.abort();
    running.cleanupOnCancel();
  }

  function cancelAllGeneration() {
    activeBatchSeq += 1;
    batchProgress.value = { total: 0, completed: 0, active: false };
    for (const platformId of activeJobs.keys()) cancelGeneration(platformId);
  }

  onScopeDispose(cancelAllGeneration);

  async function generateForPlatform(platformId: SocialPlatformId, instructionOverride?: string) {
    const draft = options.ensureDraft(platformId);
    const effectiveInstruction = (instructionOverride ?? customInstruction.value).trim();
    const fragments = resolveGenerationFragments(options.sources.value, draft.title, effectiveInstruction);
    if (fragments.length === 0) {
      draft.lastError = options.emptySourceMessage();
      return;
    }
    cancelGeneration(platformId);
    const controller = new AbortController();
    const jobId = `pub-ai-${platformId}-${Date.now()}-${++nextJobSeq}`;
    const snapshot = {
      title: draft.title,
      subtitle: draft.subtitle,
      digest: draft.digest,
      bodyMarkdown: draft.bodyMarkdown,
      threadItems: draft.threadItems.map((item) => ({ ...item, assetIds: [...item.assetIds] })),
      tags: [...draft.tags],
    };
    const preview = createStreamPreviewFlusher(draft, controller.signal);
    activeJobs.set(platformId, {
      jobId,
      controller,
      cleanupOnCancel: () => {
        preview.cancel();
        Object.assign(draft, snapshot);
        draft.generating = false;
        draft.generationPhase = "idle";
      },
    });
    syncGeneratingPlatforms();

    draft.generating = true;
    draft.generationPhase = "thinking";
    draft.lastError = null;
    try {
      const output = await generateSocialPostStream({
        platformId,
        platformGuide: buildPlatformPromptGuide(getPlatformSpec(platformId), {
          tier: draft.xAccountTier,
          format: draft.xPostFormat,
        }),
        tone: tone.value,
        length: length.value,
        targetLanguage: targetLanguage.value,
        includeCitations: includeCitations.value,
        audience: audience.value.trim() || undefined,
        customInstruction: effectiveInstruction || undefined,
        previousDraft: resolveRefineDraft(draft, instructionOverride),
        visualAssetPath: pickPrimaryVisualAssetPath(options.sources.value, draft.extraMediaAssets),
        sources: fragments,
        jobId,
        target: aiTarget.value,
        signal: controller.signal,
        onEvent: (event) => {
          if (event.event === "delta" && event.text) {
            if (draft.generationPhase !== "streaming") draft.generationPhase = "streaming";
            preview.pushDelta(event.text);
          }
        },
      });
      preview.cancel();
      if (!controller.signal.aborted) applyGeneratedTextToDraft(draft, output);
    } catch (caught) {
      preview.cancel();
      if (!controller.signal.aborted) {
        Object.assign(draft, snapshot);
        draft.lastError = getErrorMessage(caught);
      }
    } finally {
      preview.cancel();
      if (activeJobs.get(platformId)?.jobId === jobId) {
        draft.generating = false;
        draft.generationPhase = "idle";
        activeJobs.delete(platformId);
        syncGeneratingPlatforms();
      }
    }
  }

  async function generateForPlatforms(platformIds: readonly SocialPlatformId[]) {
    if (platformIds.length === 0) return;
    if (platformIds.length === 1) {
      await generateForPlatform(platformIds[0]!);
      return;
    }
    const batchSeq = ++activeBatchSeq;
    batchProgress.value = { total: platformIds.length, completed: 0, active: true };
    const limit = pLimit(3);
    try {
      await Promise.all(
        platformIds.map((platformId) =>
          limit(async () => {
            await generateForPlatform(platformId);
            if (activeBatchSeq === batchSeq) {
              batchProgress.value = {
                ...batchProgress.value,
                completed: Math.min(batchProgress.value.total, batchProgress.value.completed + 1),
              };
            }
          }),
        ),
      );
    } finally {
      if (activeBatchSeq === batchSeq) {
        batchProgress.value = { ...batchProgress.value, active: false };
      }
    }
  }

  return {
    tone,
    length,
    audience,
    targetLanguage,
    includeCitations,
    customInstruction,
    aiTarget,
    generatingPlatforms,
    batchProgress,
    generateForPlatform,
    generateForPlatforms,
    cancelGeneration,
    cancelAllGeneration,
  };
}
