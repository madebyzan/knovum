import { clamp } from "es-toolkit";
import type { Ref } from "vue";

import type { TaskReference } from "../../shared/contracts/task-reference";
import { isUnsettledTaskStatus, type ActiveTaskStatus, type AppTask } from "./task-model";

export function createTaskProgress(tasks: Ref<AppTask[]>) {
  function updateUnsettled(
    taskId: string,
    changes: Partial<Pick<AppTask, "progress" | "statusMessage" | "title" | "subject">>,
  ) {
    const task = tasks.value.find((candidate) => candidate.id === taskId);
    if (task && isUnsettledTaskStatus(task.status)) Object.assign(task, changes);
  }

  return {
    indeterminate(taskId: string, statusMessage?: string) {
      const task = tasks.value.find((candidate) => candidate.id === taskId);
      if (!task || !isUnsettledTaskStatus(task.status)) return;
      delete task.progress;
      if (statusMessage !== undefined) task.statusMessage = statusMessage;
    },
    progress(taskId: string, value: number, statusMessage?: string) {
      updateUnsettled(taskId, {
        progress: clamp(value, 0, 100),
        ...(statusMessage === undefined ? {} : { statusMessage }),
      });
    },
    setStatusMessage(taskId: string, statusMessage: string | undefined) {
      const task = tasks.value.find((candidate) => candidate.id === taskId);
      if (!task || !isUnsettledTaskStatus(task.status)) return;
      if (statusMessage === undefined) delete task.statusMessage;
      else task.statusMessage = statusMessage;
    },
    setStatus(taskId: string, status: ActiveTaskStatus) {
      const task = tasks.value.find((candidate) => candidate.id === taskId);
      if (!task || !isUnsettledTaskStatus(task.status)) return;
      task.status = status;
      if (status !== "running") delete task.progress;
    },
    /** Names what the work is being done to, once the work knows. */
    describeSubject: (taskId: string, subject: TaskReference) => updateUnsettled(taskId, { subject }),
    title: (taskId: string, value: string) => updateUnsettled(taskId, { title: value }),
  };
}
