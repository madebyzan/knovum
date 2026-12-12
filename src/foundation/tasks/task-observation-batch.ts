import type { Ref } from "vue";

import { getErrorMessage } from "../errors/error-format";
import type { AppTask } from "./task-model";

export type BatchTaskAction = (taskIds: readonly string[]) => Promise<void>;

export interface ObservedTaskBatchHandlers {
  retryBatch?: BatchTaskAction;
  cancelBatch?: BatchTaskAction;
  dismissBatch?: BatchTaskAction;
}

export interface ProducerBatchDispatch {
  select: (task: AppTask) => boolean;
  handlerFor: (handlers: ObservedTaskBatchHandlers | undefined) => BatchTaskAction | undefined;
  fallbackSingle?: (taskId: string) => Promise<void>;
  onStart: (batch: readonly AppTask[]) => void;
  onError: (batch: readonly AppTask[], message: string) => void;
  onFinally?: (batch: readonly AppTask[]) => void;
}

function groupByProducer(tasks: readonly AppTask[]): Map<string, AppTask[]> {
  const grouped = new Map<string, AppTask[]>();
  for (const task of tasks) {
    if (!task.producer) continue;
    const bucket = grouped.get(task.producer);
    if (bucket) bucket.push(task);
    else grouped.set(task.producer, [task]);
  }
  return grouped;
}

/**
 * Partitions taskIds into observed tasks handled by their producer's batch handler (or sequential
 * fallback) and returns any remaining taskIds for non-observed store controllers to handle.
 */
export async function dispatchObservedBatch(
  tasks: Ref<AppTask[]>,
  batchHandlersByProducer: ReadonlyMap<string, ObservedTaskBatchHandlers>,
  taskIds: readonly string[],
  dispatch: ProducerBatchDispatch,
): Promise<string[]> {
  const byId = new Map(tasks.value.map((task) => [task.id, task]));
  const selected: AppTask[] = [];
  const remaining: string[] = [];
  for (const taskId of taskIds) {
    const task = byId.get(taskId);
    if (task && dispatch.select(task)) selected.push(task);
    else remaining.push(taskId);
  }
  for (const [producer, batch] of groupByProducer(selected)) {
    const runBatch = dispatch.handlerFor(batchHandlersByProducer.get(producer));
    if (!runBatch) {
      if (!dispatch.fallbackSingle) {
        for (const task of batch) remaining.push(task.id);
        continue;
      }
      for (const task of batch) {
        // oxlint-disable-next-line eslint/no-await-in-loop -- Sequential fallback preserves order.
        await dispatch.fallbackSingle(task.id);
      }
      continue;
    }
    dispatch.onStart(batch);
    try {
      // oxlint-disable-next-line eslint/no-await-in-loop -- Producers execute one batch each.
      await runBatch(batch.map((task) => task.id));
    } catch (error) {
      dispatch.onError(batch, getErrorMessage(error));
    } finally {
      dispatch.onFinally?.(batch);
    }
  }
  return remaining;
}
