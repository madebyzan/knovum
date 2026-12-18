import { computed, onScopeDispose, readonly, shallowRef, type ComputedRef, type Ref } from "vue";

import { logDesktopError } from "../../../../foundation/desktop/logger";
import { formatErrorDiagnostic, getErrorMessage } from "../../../../foundation/errors/error-format";
import { cancelSpeechGeneration } from "../../../../foundation/voices/voice-ipc";

/** One cancellable Speech generation job, tracked by epoch so a superseded job cannot report back. */
export interface SpeechJob {
  readonly id: Readonly<Ref<string | undefined>>;
  readonly error: Readonly<Ref<string | undefined>>;
  readonly busy: ComputedRef<boolean>;
  /** Runs one job; `isCurrent` guards every write the work makes back into the caller's state. */
  run<T>(execute: (job: string, isCurrent: () => boolean) => Promise<T | undefined>): Promise<T | undefined>;
  cancel: () => Promise<void>;
  reset: () => void;
}

/**
 * @param subject names the work in a cancellation log line, which the job itself cannot describe.
 * @param clearOutput drops the caller's job output, which happens on reset and before each new run.
 */
export function useSpeechJob(subject: string, clearOutput: () => void): SpeechJob {
  const error = shallowRef<string>();
  const jobId = shallowRef<string>();
  const busy = computed(() => Boolean(jobId.value));
  let epoch = 0;
  let disposed = false;

  async function cancelJob(job: string, expectedEpoch: number, reportFailure: boolean) {
    try {
      await cancelSpeechGeneration(job);
    } catch (cause) {
      if (reportFailure && !disposed && epoch === expectedEpoch) error.value = getErrorMessage(cause);
      else void logDesktopError(`${subject} cancellation failed: ${formatErrorDiagnostic(cause)}`);
    }
  }

  function detachJob(reportFailure: boolean) {
    const job = jobId.value;
    jobId.value = undefined;
    const cancellationEpoch = ++epoch;
    return job ? cancelJob(job, cancellationEpoch, reportFailure) : Promise.resolve();
  }

  async function run<T>(
    execute: (job: string, isCurrent: () => boolean) => Promise<T | undefined>,
  ): Promise<T | undefined> {
    if (jobId.value) return undefined;
    const version = ++epoch;
    const isCurrent = () => epoch === version;
    const job = crypto.randomUUID();
    jobId.value = job;
    error.value = undefined;
    clearOutput();
    try {
      return await execute(job, isCurrent);
    } catch (cause) {
      if (isCurrent()) error.value = getErrorMessage(cause);
      return undefined;
    } finally {
      if (isCurrent()) jobId.value = undefined;
    }
  }

  function reset() {
    void detachJob(false);
    clearOutput();
    error.value = undefined;
  }

  onScopeDispose(() => {
    disposed = true;
    void detachJob(false);
  });

  return { id: readonly(jobId), error: readonly(error), busy, run, cancel: () => detachJob(true), reset };
}
