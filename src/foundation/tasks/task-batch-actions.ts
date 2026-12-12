import { keyBy, partition } from "es-toolkit";
import type { Ref } from "vue";

import { isRetryableTask, isTerminalTaskStatus, type AppTask } from "./task-model";

interface TaskBatchObservation {
  handlesDismiss: (taskId: string) => boolean;
  dismiss: (taskId: string) => Promise<void>;
  dismissBatch: (taskIds: readonly string[]) => Promise<string[]>;
  cancelBatch: (taskIds: readonly string[]) => Promise<string[]>;
  handlesRetry: (taskId: string) => boolean;
  retry: (taskId: string) => Promise<void>;
  retryBatch: (taskIds: readonly string[]) => Promise<string[]>;
}

interface TaskBatchRetry {
  retryingAll: Ref<boolean>;
  retry: (taskId: string) => Promise<void>;
  retryAll: (runRetry: (taskId: string) => Promise<void>, taskIds: readonly string[]) => Promise<void>;
}

interface TaskBatchActionsOptions {
  tasks: Ref<AppTask[]>;
  observation: TaskBatchObservation;
  retryController: TaskBatchRetry;
  cancel: (taskId: string) => Promise<void>;
  removeMany: (taskIds: ReadonlySet<string>) => void;
}

export function createTaskBatchActions({
  tasks,
  observation,
  retryController,
  cancel,
  removeMany,
}: TaskBatchActionsOptions) {
  function dismiss(taskId: string) {
    if (observation.handlesDismiss(taskId)) {
      void observation.dismiss(taskId);
      return;
    }
    const task = tasks.value.find((candidate) => candidate.id === taskId);
    if (task?.durable && !isTerminalTaskStatus(task.status)) return;
    removeMany(new Set([taskId]));
  }

  function dismissLocal(taskIds: readonly string[]) {
    if (!taskIds.length) return;
    const byId = keyBy(tasks.value, (task) => task.id);
    const removable = new Set<string>();
    for (const taskId of taskIds) {
      const task = byId[taskId];
      if (!task) continue;
      if (task.durable && !isTerminalTaskStatus(task.status)) continue;
      removable.add(taskId);
    }
    removeMany(removable);
  }

  async function dismissAll(taskIds: readonly string[]) {
    if (!taskIds.length) return;
    const [observedIds, localIds] = partition(taskIds, (taskId) => observation.handlesDismiss(taskId));
    dismissLocal(localIds);
    if (!observedIds.length) return;
    const remaining = await observation.dismissBatch(observedIds);
    dismissLocal(remaining);
  }

  async function cancelAll(taskIds: readonly string[]) {
    if (!taskIds.length) return;
    const remaining = await observation.cancelBatch(taskIds);
    for (const taskId of remaining) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- Fallback cancels remaining local tasks in order.
      await cancel(taskId);
    }
  }

  async function retry(taskId: string) {
    if (observation.handlesRetry(taskId)) await observation.retry(taskId);
    else await retryController.retry(taskId);
  }

  async function retryAll(taskIds?: readonly string[]) {
    if (retryController.retryingAll.value) return;
    const allowed = taskIds ? new Set(taskIds) : undefined;
    const targets = tasks.value
      .filter((task) => (!allowed || allowed.has(task.id)) && isRetryableTask(task))
      .map((task) => task.id);
    if (!targets.length) return;
    retryController.retryingAll.value = true;
    try {
      const remaining = await observation.retryBatch(targets);
      if (remaining.length > 0) {
        retryController.retryingAll.value = false;
        await retryController.retryAll(retry, remaining);
      }
    } finally {
      retryController.retryingAll.value = false;
    }
  }

  return {
    dismiss,
    dismissAll,
    cancelAll,
    retry,
    retryAll,
  };
}
