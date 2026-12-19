import { readonly, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

import type { SpeechSignalReport } from "../../../../shared/contracts/generated/spaces/SpeechSignalReport";
import { inspectSpeechSignal } from "./signal-inspection-ipc";
import { useSpeechJob } from "./use-speech-job";

interface InspectionContext {
  projectId: MaybeRefOrGetter<string>;
  revisionId: MaybeRefOrGetter<string>;
}

export function useSpeechSignalInspection(context: InspectionContext) {
  const report = shallowRef<SpeechSignalReport>();
  const scannedMs = shallowRef(0);
  const job = useSpeechJob("Speech signal inspection", () => {
    report.value = undefined;
    scannedMs.value = 0;
  });

  async function inspect(): Promise<SpeechSignalReport | undefined> {
    return job.run(async (id, isCurrent) => {
      const inspection = await inspectSpeechSignal(
        { projectId: toValue(context.projectId), revisionId: toValue(context.revisionId), jobId: id },
        (value) => {
          if (isCurrent()) scannedMs.value = value;
        },
      );
      if (!isCurrent()) return undefined;
      report.value = inspection;
      return inspection;
    });
  }

  watch([() => toValue(context.projectId), () => toValue(context.revisionId)], job.reset, { flush: "sync" });
  return {
    cancel: job.cancel,
    error: job.error,
    inspect,
    jobId: job.id,
    report: readonly(report),
    scannedMs: readonly(scannedMs),
  };
}
