import { open } from "@tauri-apps/plugin-dialog";
import { computed, onScopeDispose, shallowRef, watch, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { preferredLocalModel } from "../../../foundation/ai/local-model-choice";
import { decodeAppError } from "../../../foundation/errors/app-error";
import { getErrorMessage } from "../../../foundation/errors/error-format";
import type { PreparedVoiceReference } from "../../../shared/contracts/generated/spaces/PreparedVoiceReference";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import { cancelSpeechGeneration } from "./ipc";
import { authorizeVoiceReferenceSource, prepareVoiceReference } from "./voice-reference-ipc";

export interface VoiceReferenceEditorProps {
  readonly language: string;
  readonly disabled: boolean;
  readonly sourceNode?: SpaceCanvasNode | undefined;
  readonly maxDurationMs?: number | undefined;
}

export function useVoiceReferenceEditor(
  props: VoiceReferenceEditorProps,
  model: Ref<PreparedVoiceReference | undefined>,
) {
  const { t } = useI18n();
  const sourcePath = computed(() => {
    const data = props.sourceNode?.data;
    return data?.kind === "audio" || data?.kind === "video" ? data.assetPath : undefined;
  });
  const path = shallowRef(sourcePath.value ?? "");
  const start = shallowRef("0");
  const end = shallowRef("0");
  const durationMs = shallowRef<number>();
  const sourceVersion = shallowRef(0);
  const jobId = shallowRef<string>();
  const isCancelling = shallowRef(false);
  const error = shallowRef<string>();
  const maxSeconds = computed(() => (props.maxDurationMs ?? 30_000) / 1000);
  const selectionValid = computed(
    () =>
      Number.isFinite(Number(start.value)) &&
      Number(end.value) - Number(start.value) >= 5 &&
      Number(end.value) - Number(start.value) <= maxSeconds.value &&
      Number(start.value) >= 0 &&
      durationMs.value !== undefined &&
      Math.round(Number(end.value) * 1000) <= durationMs.value,
  );
  const canPrepare = computed(() =>
    Boolean(path.value && selectionValid.value && !jobId.value && !isCancelling.value && !props.disabled),
  );
  let epoch = 0;
  let jobEpoch = 0;
  let disposed = false;
  function isCurrent(version: number) {
    return !disposed && version === epoch;
  }
  async function cancel() {
    const job = jobId.value;
    const version = jobEpoch;
    if (!job || isCancelling.value) return;
    isCancelling.value = true;
    try {
      await cancelSpeechGeneration(job);
    } catch (cause) {
      if (isCurrent(version) && jobId.value === job) error.value = getErrorMessage(cause);
    } finally {
      isCancelling.value = false;
    }
  }
  function invalidate() {
    epoch += 1;
    model.value = undefined;
    void cancel();
  }
  watch([start, end, () => props.language], invalidate);
  function replaceSource(source: string) {
    invalidate();
    durationMs.value = undefined;
    start.value = "0";
    end.value = "0";
    path.value = source;
    sourceVersion.value += 1;
  }
  watch([sourcePath, () => props.sourceNode?.data.sourceRevision], ([source]) => {
    if (source) replaceSource(source);
  });
  onScopeDispose(() => {
    disposed = true;
    invalidate();
  });
  async function choose() {
    const version = epoch;
    try {
      const selected = await open({
        multiple: false,
        directory: false,
        filters: [
          { name: t("spaces.speech.reference.title"), extensions: ["wav", "flac", "mp3", "m4a", "ogg"] },
        ],
      });
      if (typeof selected !== "string" || !isCurrent(version)) return;
      const authorizedPath = await authorizeVoiceReferenceSource(selected);
      if (!isCurrent(version)) return;
      replaceSource(authorizedPath);
      error.value = undefined;
    } catch (cause) {
      if (isCurrent(version)) error.value = getErrorMessage(cause);
    }
  }
  async function prepareReference(job: string, version: number): Promise<PreparedVoiceReference | undefined> {
    const validationModel = await preferredLocalModel("transcription");
    if (!validationModel || !isCurrent(version)) return undefined;
    const prepared = await prepareVoiceReference({
      jobId: job,
      sourcePath: path.value,
      language: props.language,
      startMs: Math.round(Number(start.value) * 1000),
      endMs: Math.round(Number(end.value) * 1000),
      model: validationModel,
    });
    if (props.sourceNode && prepared.sourceRevision !== props.sourceNode.data.sourceRevision)
      throw new Error(t("spaces.speech.reference.sourceChanged"));
    return prepared;
  }
  async function prepare() {
    if (!canPrepare.value) return;
    const version = ++epoch;
    jobEpoch = version;
    const job = crypto.randomUUID();
    jobId.value = job;
    model.value = undefined;
    error.value = undefined;
    try {
      const prepared = await prepareReference(job, version);
      if (prepared && isCurrent(version)) {
        model.value = prepared;
        error.value = undefined;
      }
    } catch (cause) {
      if (isCurrent(version) && decodeAppError(cause)?.code !== "cancelled")
        error.value = getErrorMessage(cause);
    } finally {
      if (jobId.value === job) jobId.value = undefined;
    }
  }
  watch(maxSeconds, (limit) => {
    if (durationMs.value === undefined) return;
    const currentStart = Number(start.value);
    const currentEnd = Number(end.value);
    if (Number.isFinite(currentStart) && Number.isFinite(currentEnd) && currentEnd - currentStart > limit) {
      end.value = String(Math.min(durationMs.value / 1000, currentStart + limit));
    }
  });
  function selectionLoaded(sourceDurationMs: number) {
    durationMs.value = sourceDurationMs;
    end.value = String(Math.min(sourceDurationMs / 1000, 15, maxSeconds.value));
  }
  return {
    path,
    start,
    end,
    durationMs,
    maxSeconds,
    sourceVersion,
    jobId,
    isCancelling,
    error,
    selectionValid,
    canPrepare,
    cancel,
    choose,
    prepare,
    selectionLoaded,
  };
}
