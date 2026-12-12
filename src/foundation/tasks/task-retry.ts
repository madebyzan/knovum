import { ref, type Ref } from "vue";

import type { StrictOmit } from "../../shared/contracts/strict-omit";
import { getErrorMessage } from "../errors/error-format";
import {
  isRetryableTask,
  isRetryableTaskStatus,
  type AppTask,
  type NonRunningTaskStatus,
  type RetryableTaskStatus,
} from "./task-model";

export type RetryTask = () => Promise<void>;
export interface RestoreFailedOptions {
  settlement?: "automatic" | "external";
}

interface RetryDescriptor {
  run: RetryTask;
  settlement: "automatic" | "external";
  forStatus: RetryableTaskStatus;
}

interface TaskRetryOptions {
  tasks: Ref<AppTask[]>;
  succeed: (taskId: string) => void;
  trimHistory: () => void;
  externallySettledTaskIds: Set<string>;
}

export function createTaskRetryController({
  tasks,
  succeed,
  trimHistory,
  externallySettledTaskIds,
}: TaskRetryOptions) {
  const retryDescriptorByTaskId = new Map<string, RetryDescriptor>();
  const observationRetryByTaskId = new Map<string, RetryTask>();
  const retryingAll = ref(false);

  async function retryAll(retryOne: (taskId: string) => Promise<void>, taskIds?: readonly string[]) {
    if (retryingAll.value) return;
    const allowed = taskIds ? new Set(taskIds) : undefined;
    const targets = tasks.value
      .filter((task) => (!allowed || allowed.has(task.id)) && isRetryableTask(task))
      .map((task) => task.id);
    if (!targets.length) return;
    retryingAll.value = true;
    try {
      for (const taskId of targets) {
        // oxlint-disable-next-line eslint/no-await-in-loop -- Retries execute sequentially to preserve order.
        await retryOne(taskId);
      }
    } finally {
      retryingAll.value = false;
    }
  }

  function restoreFailed(
    task: StrictOmit<AppTask, "status">,
    retryTask: RetryTask,
    options: RestoreFailedOptions = {},
  ) {
    if (tasks.value.some(({ id }) => id === task.id)) return false;
    tasks.value.unshift({ ...task, status: "failed", retryable: true });
    retryDescriptorByTaskId.set(task.id, {
      run: retryTask,
      settlement: options.settlement ?? "automatic",
      forStatus: "failed",
    });
    trimHistory();
    return true;
  }

  function setRetry(taskId: string, retryTask: RetryTask, options: RestoreFailedOptions = {}) {
    const task = tasks.value.find((candidate) => candidate.id === taskId);
    if (!task || !isRetryableTaskStatus(task.status)) return;
    retryDescriptorByTaskId.set(taskId, {
      run: retryTask,
      settlement: options.settlement ?? "automatic",
      forStatus: task.status,
    });
    task.retryable = true;
  }

  function settle(task: AppTask, status: NonRunningTaskStatus) {
    observationRetryByTaskId.delete(task.id);
    if (status !== "failed") {
      retryDescriptorByTaskId.delete(task.id);
      task.retryable = false;
      return;
    }
    if (retryDescriptorByTaskId.get(task.id)?.forStatus === "attention") {
      retryDescriptorByTaskId.delete(task.id);
    }
    if (!retryDescriptorByTaskId.has(task.id)) task.retryable = false;
  }

  function clearRetry(taskId: string) {
    retryDescriptorByTaskId.delete(taskId);
    if (observationRetryByTaskId.has(taskId)) return;
    const task = tasks.value.find((candidate) => candidate.id === taskId);
    if (task) task.retryable = false;
  }

  function markObservationUnavailable(taskId: string, message: string, retryTask: RetryTask) {
    const task = tasks.value.find((candidate) => candidate.id === taskId);
    if (!task || (task.status !== "running" && task.status !== "attention")) return;
    task.status = "attention";
    task.statusMessage = message;
    task.retryable = true;
    observationRetryByTaskId.set(taskId, retryTask);
  }

  function resumeObservation(taskId: string) {
    const task = tasks.value.find((candidate) => candidate.id === taskId);
    if (!task || task.status !== "attention") return;
    task.status = "running";
    task.retryable = false;
    observationRetryByTaskId.delete(taskId);
  }

  async function retryObservation(taskId: string, task: AppTask) {
    const observe = observationRetryByTaskId.get(taskId);
    if (!observe || !task.retryable) return;
    resumeObservation(taskId);
    try {
      await observe();
    } catch (error) {
      markObservationUnavailable(taskId, getErrorMessage(error), observe);
    }
  }

  function failRetry(
    taskId: string,
    error: unknown,
    previousStatus: RetryableTaskStatus,
    settlement: "automatic" | "external",
  ) {
    const current = tasks.value.find((candidate) => candidate.id === taskId);
    if (current?.status === "failed") {
      current.retryable = true;
      return;
    }
    if (current?.status !== "running") return;
    if (previousStatus === "attention" && settlement === "external") {
      current.status = "attention";
    } else {
      externallySettledTaskIds.delete(taskId);
      current.status = "failed";
    }
    current.statusMessage = getErrorMessage(error);
    current.retryable = true;
  }

  async function retry(taskId: string) {
    const task = tasks.value.find((candidate) => candidate.id === taskId);
    if (task?.status === "attention" && observationRetryByTaskId.has(taskId))
      return retryObservation(taskId, task);
    const retryDescriptor = retryDescriptorByTaskId.get(taskId);
    if (!task || !isRetryableTaskStatus(task.status) || !retryDescriptor) return;
    const previousStatus = task.status;
    task.status = "running";
    task.retryable = false;
    delete task.progress;
    if (retryDescriptor.settlement === "external") externallySettledTaskIds.add(taskId);
    try {
      await retryDescriptor.run();
      succeed(taskId);
    } catch (error) {
      failRetry(taskId, error, previousStatus, retryDescriptor.settlement);
    }
  }

  return {
    delete: (taskId: string) => {
      retryDescriptorByTaskId.delete(taskId);
      observationRetryByTaskId.delete(taskId);
    },
    clear: () => {
      retryDescriptorByTaskId.clear();
      observationRetryByTaskId.clear();
    },
    restoreFailed,
    setRetry,
    clearRetry,
    settle,
    markObservationUnavailable,
    resumeObservation,
    retry,
    retryingAll,
    retryAll,
  };
}
