import { tryOnScopeDispose } from "@vueuse/core";
import { readonly, shallowRef } from "vue";

import type { SpeechAudioOutput } from "../../shared/contracts/generated/spaces/SpeechAudioOutput";
import type { SpeechGenerationProgress } from "../../shared/contracts/generated/spaces/SpeechGenerationProgress";
import type { SpeechPreviewAudioChunk } from "../../shared/contracts/generated/spaces/SpeechPreviewAudioChunk";
import type { VoicePreviewSource } from "../../shared/contracts/generated/spaces/VoicePreviewSource";
import { toDesktopAssetUrl } from "../desktop/asset-url";
import { logDesktopError } from "../desktop/logger";
import { decodeAppError } from "../errors/app-error";
import { formatErrorDiagnostic, getErrorMessage } from "../errors/error-format";
import { PreviewAudioQueue } from "./preview-audio-queue";
import { cancelSpeechGeneration, discardSpeechPreview, previewVoice } from "./voice-ipc";

interface PreviewInput {
  text: string;
  source: VoicePreviewSource;
  pronunciationLexicon: Record<string, string>;
  deliveryInstruction: string;
}

function buildPreviewRequest(jobId: string, input: PreviewInput) {
  const instruction = input.deliveryInstruction.trim();
  return {
    jobId,
    source: input.source,
    text: input.text,
    pronunciationLexicon: input.pronunciationLexicon,
    ...(instruction ? { deliveryInstruction: instruction } : {}),
  };
}

export function useSpeechPreview() {
  const preview = shallowRef<SpeechAudioOutput & { source: string }>();
  const progress = shallowRef<SpeechGenerationProgress>();
  const jobId = shallowRef<string>();
  const listening = shallowRef(false);
  const error = shallowRef<string>();
  let errorEpoch = 0;
  const audioQueue = new PreviewAudioQueue((playing) => {
    listening.value = playing;
  });

  function discard(
    path: string,
    {
      reportFailure = true,
      expectedEpoch = errorEpoch,
    }: { reportFailure?: boolean; expectedEpoch?: number } = {},
  ) {
    void discardSpeechPreview(path).catch((cause) => {
      if (reportFailure && expectedEpoch === errorEpoch && !error.value) {
        error.value = getErrorMessage(cause);
      } else {
        void logDesktopError(`Speech preview cleanup failed: ${formatErrorDiagnostic(cause)}`);
      }
    });
  }

  function clearPreview({ reportCleanupFailure = true }: { reportCleanupFailure?: boolean } = {}) {
    audioQueue.stop();
    const path = preview.value?.path;
    preview.value = undefined;
    progress.value = undefined;
    if (path) discard(path, { reportFailure: reportCleanupFailure });
  }

  function reset() {
    errorEpoch += 1;
    const active = jobId.value;
    if (active)
      void cancelSpeechGeneration(active).catch((cause) => {
        void logDesktopError(`Speech preview reset cancellation failed: ${formatErrorDiagnostic(cause)}`);
      });
    jobId.value = undefined;
    error.value = undefined;
    clearPreview({ reportCleanupFailure: false });
  }

  function clearJob(job: string) {
    if (jobId.value === job) jobId.value = undefined;
  }

  function handleChunk(chunk: SpeechPreviewAudioChunk, job: string) {
    if (jobId.value !== job) return;
    try {
      audioQueue.enqueue(chunk);
    } catch (cause) {
      const expectedEpoch = errorEpoch;
      jobId.value = undefined;
      audioQueue.stop(job);
      error.value = getErrorMessage(cause);
      void cancelSpeechGeneration(job).catch((cancelCause) => {
        if (expectedEpoch === errorEpoch && !error.value) error.value = getErrorMessage(cancelCause);
        else
          void logDesktopError(
            `Speech preview failure cancellation failed: ${formatErrorDiagnostic(cancelCause)}`,
          );
      });
    }
  }

  function updateProgress(value: SpeechGenerationProgress, job: string) {
    if (jobId.value === job) progress.value = value;
  }

  function commitPreviewOutput(output: SpeechAudioOutput, expectedJobId: string, previousPath?: string) {
    if (jobId.value !== expectedJobId) {
      discard(output.path, { reportFailure: false });
      return;
    }
    preview.value = { ...output, source: toDesktopAssetUrl(output.path) };
    if (previousPath) discard(previousPath);
    error.value = undefined;
  }

  async function previewSource(
    text: string,
    source: VoicePreviewSource,
    pronunciationLexicon: Record<string, string>,
    deliveryInstruction = "",
  ) {
    if (jobId.value) return;
    errorEpoch += 1;
    const nextJobId = crypto.randomUUID();
    const previousPath = preview.value?.path;
    jobId.value = nextJobId;
    progress.value = undefined;
    error.value = undefined;
    try {
      const started = await audioQueue.start(nextJobId);
      if (!started || jobId.value !== nextJobId) return;
      const output = await previewVoice(
        buildPreviewRequest(nextJobId, { text, source, pronunciationLexicon, deliveryInstruction }),
        (value) => updateProgress(value, nextJobId),
        (chunk) => handleChunk(chunk, nextJobId),
      );
      audioQueue.flush();
      commitPreviewOutput(output, nextJobId, previousPath);
      clearJob(nextJobId);
      await audioQueue.waitUntilEnded();
    } catch (cause) {
      audioQueue.stop(nextJobId);
      reportPreviewFailure(cause, nextJobId);
    } finally {
      clearJob(nextJobId);
    }
  }

  function reportPreviewFailure(cause: unknown, expectedJobId: string) {
    if (jobId.value === expectedJobId && decodeAppError(cause)?.code !== "cancelled") {
      error.value = getErrorMessage(cause);
    }
  }

  async function cancel() {
    audioQueue.stop();
    const active = jobId.value;
    const epoch = errorEpoch;
    if (!active) return;
    await cancelSpeechGeneration(active).catch((cause) => {
      if (jobId.value === active && epoch === errorEpoch && !error.value)
        error.value = getErrorMessage(cause);
      else void logDesktopError(`Speech preview cancellation failed: ${formatErrorDiagnostic(cause)}`);
    });
  }

  tryOnScopeDispose(() => {
    reset();
  });

  return {
    preview: readonly(preview),
    progress: readonly(progress),
    jobId: readonly(jobId),
    listening: readonly(listening),
    error: readonly(error),
    peak: () => audioQueue.peak(),
    previewSource,
    previewSelection: (text: string, revisionId: string, lexicon: Record<string, string>, delivery = "") =>
      previewSource(text, { kind: "revision", revisionId }, lexicon, delivery),
    clearPreview,
    reset,
    cancel,
    stopListening: () => audioQueue.stop(),
  };
}
