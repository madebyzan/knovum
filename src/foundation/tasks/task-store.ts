import { defineStore } from "pinia";
import { computed, onScopeDispose, ref } from "vue";

import { createTaskCancellation } from "./task-cancellation";
import { TaskExecutionHandlers, type CancelTask, type OpenTask } from "./task-execution-handlers";
import { trimTaskHistory } from "./task-history";
import { isUnsettledTaskStatus, type ActiveTaskStatus, type AppTask, type TaskStatus } from "./task-model";
import { createTaskObservation, type ObservedTask, type ObservedTaskBatchHandlers } from "./task-observation";
import { createTaskProgress } from "./task-progress";
import { createTaskRetryController } from "./task-retry";

const SUCCESS_DISMISS_DELAY_MS = 10_000;

export const useTaskStore = defineStore("tasks", () => {
  const tasks = ref<AppTask[]>([]);
  const { progress, indeterminate, setStatusMessage, setStatus, title, describeSubject } =
    createTaskProgress(tasks);
  const completionTimerByTaskId = new Map<string, ReturnType<typeof setTimeout>>();
  const handlers = new TaskExecutionHandlers();
  const externallySettledTaskIds = new Set<string>();
  const running = computed(() => tasks.value.filter((task) => task.status === "running"));
  const failed = computed(() => tasks.value.filter((task) => task.status === "failed"));
  const completed = computed(() => tasks.value.filter((task) => task.status === "succeeded"));
  const retryController = createTaskRetryController({
    tasks,
    succeed: (taskId) => {
      if (!externallySettledTaskIds.has(taskId)) succeed(taskId);
    },
    trimHistory,
    externallySettledTaskIds,
  });
  const observation = createTaskObservation({ tasks, handlers, externallySettledTaskIds, removeMany });
  const cancel = createTaskCancellation({ tasks, handlers, externallySettledTaskIds, finish });

  function clearTimer(taskId: string) {
    const timer = completionTimerByTaskId.get(taskId);
    if (timer) clearTimeout(timer);
    completionTimerByTaskId.delete(taskId);
  }

  function removeMany(taskIds: ReadonlySet<string>) {
    if (taskIds.size === 0) return;
    for (const taskId of taskIds) {
      clearTimer(taskId);
      handlers.delete(taskId);
      externallySettledTaskIds.delete(taskId);
      retryController.delete(taskId);
      observation.delete(taskId);
    }
    tasks.value = tasks.value.filter((task) => !taskIds.has(task.id));
  }

  function remove(taskId: string) {
    removeMany(new Set([taskId]));
  }

  function dismiss(taskId: string) {
    if (observation.handlesDismiss(taskId)) {
      void observation.dismiss(taskId);
      return;
    }
    const task = tasks.value.find((candidate) => candidate.id === taskId);
    if (task?.durable && task.status !== "succeeded" && task.status !== "cancelled") return;
    remove(taskId);
  }

  function dismissLocal(taskIds: readonly string[]) {
    if (!taskIds.length) return;
    const byId = new Map(tasks.value.map((task) => [task.id, task]));
    const removable = new Set<string>();
    for (const taskId of taskIds) {
      const task = byId.get(taskId);
      if (!task) continue;
      if (task.durable && task.status !== "succeeded" && task.status !== "cancelled") continue;
      removable.add(taskId);
    }
    removeMany(removable);
  }

  async function dismissAll(taskIds: readonly string[]) {
    if (!taskIds.length) return;
    const observedIds: string[] = [];
    const localIds: string[] = [];
    for (const taskId of taskIds) {
      if (observation.handlesDismiss(taskId)) observedIds.push(taskId);
      else localIds.push(taskId);
    }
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

  function trimHistory() {
    trimTaskHistory(tasks, remove);
  }

  function start(
    taskTitle: string,
    statusMessage?: string,
    cancelTask?: CancelTask,
    taskId: string = crypto.randomUUID(),
  ) {
    const task: AppTask = { id: taskId, title: taskTitle, status: "running", startedAt: Date.now() };
    if (statusMessage !== undefined) task.statusMessage = statusMessage;
    if (cancelTask) {
      task.cancellable = true;
      handlers.setCancellation(task.id, cancelTask);
    }
    tasks.value.unshift(task);
    trimHistory();
    return task.id;
  }

  function restoreRunning(
    task: Omit<AppTask, "status"> & { status?: ActiveTaskStatus },
    cancelTask?: CancelTask,
  ) {
    if (tasks.value.some(({ id }) => id === task.id)) return false;
    tasks.value.unshift({
      ...task,
      status: task.status ?? "running",
      cancellable: Boolean(cancelTask),
    });
    externallySettledTaskIds.add(task.id);
    if (cancelTask) handlers.setCancellation(task.id, cancelTask);
    trimHistory();
    return true;
  }

  function finish(taskId: string, status: Exclude<TaskStatus, "running">, statusMessage?: string) {
    const task = tasks.value.find((candidate) => candidate.id === taskId);
    if (!task || !isUnsettledTaskStatus(task.status)) return undefined;
    handlers.deleteCancellation(taskId);
    externallySettledTaskIds.delete(taskId);
    retryController.settle(task, status);
    task.status = status;
    if (statusMessage !== undefined) task.statusMessage = statusMessage;
    task.cancellable = false;
    task.cancelling = false;
    task.durable = false;
    return task;
  }

  function setCancellation(taskId: string, handler?: CancelTask) {
    const task = tasks.value.find((candidate) => candidate.id === taskId);
    if (!task || !isUnsettledTaskStatus(task.status)) return;
    handlers.setCancellation(taskId, handler);
    task.cancellable = Boolean(handler);
    task.cancelling = false;
  }

  function setOpen(taskId: string, handler?: OpenTask) {
    const task = tasks.value.find((candidate) => candidate.id === taskId);
    if (!task) return;
    handlers.setOpen(taskId, handler);
    task.openable = Boolean(handler);
  }

  function succeed(taskId: string) {
    const task = finish(taskId, "succeeded");
    if (!task) return;
    task.progress = 100;
    clearTimer(taskId);
    completionTimerByTaskId.set(
      taskId,
      globalThis.setTimeout(() => dismiss(taskId), SUCCESS_DISMISS_DELAY_MS),
    );
  }

  function fail(taskId: string, value: string) {
    if (finish(taskId, "failed", value)) clearTimer(taskId);
  }

  function cancelled(taskId: string) {
    finish(taskId, "cancelled");
  }

  function reconcileObserved(
    producer: string,
    entries: readonly ObservedTask[],
    batchHandlers?: ObservedTaskBatchHandlers,
  ) {
    observation.reconcile(producer, entries, batchHandlers);
    trimHistory();
  }

  async function retry(taskId: string) {
    if (observation.handlesRetry(taskId)) await observation.retry(taskId);
    else await retryController.retry(taskId);
  }

  async function retryAll(taskIds?: readonly string[]) {
    if (retryController.retryingAll.value) return;
    const allowed = taskIds ? new Set(taskIds) : undefined;
    const targets = tasks.value
      .filter(
        (task) =>
          (!allowed || allowed.has(task.id)) &&
          (task.status === "failed" || task.status === "attention") &&
          Boolean(task.retryable),
      )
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

  onScopeDispose(() => {
    for (const timer of completionTimerByTaskId.values()) clearTimeout(timer);
    completionTimerByTaskId.clear();
    handlers.clear();
    externallySettledTaskIds.clear();
    retryController.clear();
    observation.clear();
  });

  return {
    tasks,
    running,
    failed,
    completed,
    retryingAll: retryController.retryingAll,
    start,
    restoreRunning,
    restoreFailed: retryController.restoreFailed,
    reconcileObserved,
    indeterminate,
    progress,
    setStatusMessage,
    setStatus,
    title,
    describeSubject,
    cancel,
    cancelAll,
    setCancellation,
    setOpen,
    open: (taskId: string) => handlers.open(taskId),
    resolve: (taskId: string) => handlers.resolve(taskId),
    succeed,
    fail,
    cancelled,
    setRetry: retryController.setRetry,
    clearRetry: retryController.clearRetry,
    markObservationUnavailable: retryController.markObservationUnavailable,
    resumeObservation: retryController.resumeObservation,
    retry,
    retryAll,
    dismiss,
    dismissAll,
    clearCompleted: () => void dismissAll(completed.value.map(({ id }) => id)),
  };
});
