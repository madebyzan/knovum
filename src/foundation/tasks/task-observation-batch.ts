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

function partitionObservedTasks(
  tasks: readonly AppTask[],
  taskIds: readonly string[],
  select: (task: AppTask) => boolean,
): { selected: AppTask[]; remaining: string[] } {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const selected: AppTask[] = [];
  const remaining: string[] = [];
  for (const taskId of taskIds) {
    const task = byId.get(taskId);
    if (task && select(task)) selected.push(task);
    else remaining.push(taskId);
  }
  return { selected, remaining };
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

async function runFallbackBatch(
  batch: readonly AppTask[],
  fallbackSingle: ((taskId: string) => Promise<void>) | undefined,
  remaining: string[],
): Promise<void> {
  if (!fallbackSingle) {
    for (const task of batch) remaining.push(task.id);
    return;
  }
  for (const task of batch) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- Sequential fallback preserves order.
    await fallbackSingle(task.id);
  }
}

async function executeProducerBatch(
  batch: readonly AppTask[],
  runBatch: BatchTaskAction,
  dispatch: ProducerBatchDispatch,
): Promise<void> {
  dispatch.onStart(batch);
  try {
    await runBatch(batch.map((task) => task.id));
  } catch (error) {
    dispatch.onError(batch, getErrorMessage(error));
  } finally {
    dispatch.onFinally?.(batch);
  }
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
  const { selected, remaining } = partitionObservedTasks(tasks.value, taskIds, dispatch.select);
  for (const [producer, batch] of groupByProducer(selected)) {
    const runBatch = dispatch.handlerFor(batchHandlersByProducer.get(producer));
    if (!runBatch) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- Producers execute sequentially.
      await runFallbackBatch(batch, dispatch.fallbackSingle, remaining);
      continue;
    }
    // oxlint-disable-next-line eslint/no-await-in-loop -- Producers execute one batch each.
    await executeProducerBatch(batch, runBatch, dispatch);
  }
  return remaining;
}
