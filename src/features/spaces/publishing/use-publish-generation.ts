import { onBeforeUnmount, ref, type Ref } from "vue";

import { getErrorMessage } from "../../../foundation/errors/error-format";
import type { SocialPostLength } from "../../../shared/contracts/generated/ai/SocialPostLength";
import type { SocialPostTone } from "../../../shared/contracts/generated/ai/SocialPostTone";
import type { SocialPlatformId } from "../../../shared/contracts/generated/spaces/SocialPlatformId";
import { getPlatformSpec } from "./destinations/catalog";
import { applyGeneratedTextToDraft, type PlatformDraftState } from "./draft-state";
import { cancelPublishAiJob, generateSocialPostStream } from "./publish-ipc";
import { buildAiSourceFragments, type SourceInclusionState } from "./source-inclusion";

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

  const activeJobs = new Map<SocialPlatformId, { jobId: string; controller: AbortController }>();

  function cancelGeneration(platformId: SocialPlatformId) {
    const running = activeJobs.get(platformId);
    if (!running) return;
    running.controller.abort();
    void cancelPublishAiJob(running.jobId).catch(() => undefined);
    activeJobs.delete(platformId);
  }

  onBeforeUnmount(() => {
    for (const platformId of activeJobs.keys()) cancelGeneration(platformId);
  });

  async function generateForPlatform(platformId: SocialPlatformId, instructionOverride?: string) {
    const draft = options.ensureDraft(platformId);
    const fragments = buildAiSourceFragments(options.sources.value);
    if (fragments.length === 0) {
      draft.lastError = options.emptySourceMessage();
      return;
    }
    cancelGeneration(platformId);
    const controller = new AbortController();
    const jobId = `pub-ai-${platformId}-${Date.now()}`;
    activeJobs.set(platformId, { jobId, controller });

    draft.generating = true;
    draft.lastError = null;
    try {
      const spec = getPlatformSpec(platformId);
      const effectiveInstruction = (instructionOverride ?? customInstruction.value).trim() || undefined;
      const output = await generateSocialPostStream({
        platformId,
        platformGuide: spec.promptGuide,
        tone: tone.value,
        length: length.value,
        targetLanguage: targetLanguage.value,
        includeCitations: includeCitations.value,
        audience: audience.value.trim() || undefined,
        customInstruction: effectiveInstruction,
        previousDraft: draft.bodyMarkdown.trim() || undefined,
        sources: fragments,
        jobId,
        signal: controller.signal,
        onEvent: () => undefined,
      });
      applyGeneratedTextToDraft(draft, output);
    } catch (caught) {
      if (!controller.signal.aborted) {
        draft.lastError = getErrorMessage(caught);
      }
    } finally {
      draft.generating = false;
      activeJobs.delete(platformId);
    }
  }

  async function generateForPlatforms(platformIds: readonly SocialPlatformId[]) {
    await Promise.all(platformIds.map((platformId) => generateForPlatform(platformId)));
  }

  return {
    tone,
    length,
    audience,
    targetLanguage,
    includeCitations,
    customInstruction,
    generateForPlatform,
    generateForPlatforms,
    cancelGeneration,
  };
}
