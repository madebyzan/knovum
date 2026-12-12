import type { Ref } from "vue";

import { getErrorMessage } from "../errors/error-format";
import type { CancelTask, OpenTask, ResolveTask, TaskExecutionHandlers } from "./task-execution-handlers";
import type { AppTask } from "./task-model";
import { dispatchObservedBatch, type ObservedTaskBatchHandlers } from "./task-observation-batch";
import type { RetryTask } from "./task-retry";

export type { BatchTaskAction, ObservedTaskBatchHandlers } from "./task-observation-batch";
export type DismissTask = () => Promise<void> | void;

export interface ObservedTask {
  task: AppTask;
  cancel?: CancelTask;
  retry?: RetryTask;
  dismiss?: DismissTask;
  open?: OpenTask;
  resolve?: ResolveTask;
}

interface TaskObservationOptions {
  tasks: Ref<AppTask[]>;
  handlers: TaskExecutionHandlers;
  externallySettledTaskIds: Set<string>;
  removeMany: (taskIds: ReadonlySet<string>) => void;
}

export function createTaskObservation({
  tasks,
  handlers,
  externallySettledTaskIds,
  removeMany,
}: TaskObservationOptions) {
  const retryByTaskId = new Map<string, RetryTask>();
  const dismissByTaskId = new Map<string, DismissTask>();
  const batchHandlersByProducer = new Map<string, ObservedTaskBatchHandlers>();
  const retryingTaskIds = new Set<string>();
  const canRetry = (taskId: string, handler?: RetryTask) => Boolean(handler) && !retryingTaskIds.has(taskId);

  function reconcile(
    producer: string,
    observations: readonly ObservedTask[],
    batchHandlers?: ObservedTaskBatchHandlers,
  ) {
    if (batchHandlers) batchHandlersByProducer.set(producer, batchHandlers);
    else batchHandlersByProducer.delete(producer);

    const previousTaskById = new Map<string, AppTask>();
    const incomingIds = new Set(observations.map(({ task }) => task.id));
    const removedIds = new Set<string>();
    for (const task of tasks.value) {
      if (task.producer !== producer) continue;
      previousTaskById.set(task.id, task);
      if (!incomingIds.has(task.id)) removedIds.add(task.id);
    }
    if (removedIds.size > 0) removeMany(removedIds);

    const added: AppTask[] = [];
    for (const entry of observations) {
      const created = sync(producer, entry, previousTaskById.get(entry.task.id));
      if (created) added.push(created);
    }
    if (added.length > 0) {
      added.reverse();
      tasks.value.unshift(...added);
    }
  }

  function sync(
    producer: string,
    { task: next, cancel, retry: retryTask, dismiss: dismissTask, open, resolve }: ObservedTask,
    current?: AppTask,
  ): AppTask | undefined {
    const flags = {
      producer,
      durable: true,
      cancellable: Boolean(cancel),
      retryable: canRetry(next.id, retryTask),
      dismissible: Boolean(dismissTask),
      openable: Boolean(open),
      resolvable: Boolean(resolve),
    };
    let created: AppTask | undefined;
    if (current) {
      const keepRunning = current.status === "running" && next.status === "running";
      Object.assign(current, next, flags, {
        cancelling: current.status === next.status ? current.cancelling : false,
        progress: keepRunning ? current.progress : undefined,
        statusMessage:
          next.status === "running" ? (keepRunning ? current.statusMessage : undefined) : next.statusMessage,
      });
    } else {
      created = { ...next, ...flags };
    }
    externallySettledTaskIds.add(next.id);
    handlers.setCancellation(next.id, cancel);
    handlers.setOpen(next.id, open);
    handlers.setResolve(next.id, resolve);
    if (retryTask) retryByTaskId.set(next.id, retryTask);
    else retryByTaskId.delete(next.id);
    if (dismissTask) dismissByTaskId.set(next.id, dismissTask);
    else dismissByTaskId.delete(next.id);
    return created;
  }

  async function retry(taskId: string) {
    const task = tasks.value.find((candidate) => candidate.id === taskId);
    const handler = retryByTaskId.get(taskId);
    if (!task || task.status !== "failed" || !handler || !task.retryable) return;
    retryingTaskIds.add(taskId);
    task.retryable = false;
    try {
      await handler();
    } catch (error) {
      task.statusMessage = getErrorMessage(error);
    } finally {
      retryingTaskIds.delete(taskId);
      if (task.status === "failed") task.retryable = true;
    }
  }

  async function dismiss(taskId: string) {
    const task = tasks.value.find((candidate) => candidate.id === taskId);
    const handler = dismissByTaskId.get(taskId);
    if (!task || !handler || !task.dismissible) return;
    task.dismissible = false;
    try {
      await handler();
    } catch (error) {
      task.statusMessage = getErrorMessage(error);
      task.dismissible = true;
    }
  }

  const retryBatch = (taskIds: readonly string[]) =>
    dispatchObservedBatch(tasks, batchHandlersByProducer, taskIds, {
      select: (task) => task.status === "failed" && Boolean(task.retryable) && retryByTaskId.has(task.id),
      handlerFor: (batch) => batch?.retryBatch,
      fallbackSingle: retry,
      onStart: (batch) => {
        for (const task of batch) {
          retryingTaskIds.add(task.id);
          task.retryable = false;
        }
      },
      onError: (batch, message) => {
        for (const task of batch) task.statusMessage = message;
      },
      onFinally: (batch) => {
        for (const task of batch) {
          retryingTaskIds.delete(task.id);
          if (task.status === "failed") task.retryable = true;
        }
      },
    });

  const cancelBatch = (taskIds: readonly string[]) =>
    dispatchObservedBatch(tasks, batchHandlersByProducer, taskIds, {
      select: (task) => Boolean(task.cancellable && !task.cancelling),
      handlerFor: (batch) => batch?.cancelBatch,
      onStart: (batch) => {
        for (const task of batch) task.cancelling = true;
      },
      onError: (batch, message) => {
        for (const task of batch) {
          task.cancelling = false;
          task.statusMessage = message;
        }
      },
    });

  const dismissBatch = (taskIds: readonly string[]) =>
    dispatchObservedBatch(tasks, batchHandlersByProducer, taskIds, {
      select: (task) => Boolean(task.dismissible) && dismissByTaskId.has(task.id),
      handlerFor: (batch) => batch?.dismissBatch,
      fallbackSingle: dismiss,
      onStart: (batch) => {
        for (const task of batch) task.dismissible = false;
      },
      onError: (batch, message) => {
        for (const task of batch) {
          task.statusMessage = message;
          task.dismissible = true;
        }
      },
    });

  return {
    reconcile,
    retry,
    retryBatch,
    cancelBatch,
    dismiss,
    dismissBatch,
    handlesRetry: (taskId: string) => retryByTaskId.has(taskId),
    handlesDismiss: (taskId: string) => dismissByTaskId.has(taskId),
    delete: (taskId: string) => {
      retryByTaskId.delete(taskId);
      dismissByTaskId.delete(taskId);
      retryingTaskIds.delete(taskId);
    },
    clear: () => {
      retryByTaskId.clear();
      dismissByTaskId.clear();
      batchHandlersByProducer.clear();
      retryingTaskIds.clear();
    },
  };
}
