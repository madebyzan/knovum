import { readonly, shallowRef, watch, type Ref } from "vue";

import { inspectSpeechSignal } from "../../../../foundation/voices/signal-inspection-ipc";
import type { SpeechSignalReport } from "../../../../shared/contracts/generated/spaces/SpeechSignalReport";
import { useSpeechJob } from "./use-speech-job";

interface InspectionContext {
  projectId: Readonly<Ref<string>>;
  revisionId: Readonly<Ref<string>>;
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
        { projectId: context.projectId.value, revisionId: context.revisionId.value, jobId: id },
        (value) => {
          if (isCurrent()) scannedMs.value = value;
        },
      );
      if (!isCurrent()) return undefined;
      report.value = inspection;
      return inspection;
    });
  }

  watch([context.projectId, context.revisionId], job.reset, { flush: "sync" });
  return {
    cancel: job.cancel,
    error: job.error,
    inspect,
    jobId: job.id,
    report: readonly(report),
    scannedMs: readonly(scannedMs),
  };
}
