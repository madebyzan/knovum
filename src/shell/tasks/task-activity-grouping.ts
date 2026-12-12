import type { AppTask, TaskStatus } from "../../foundation/tasks/task-model";
import type { TaskReference } from "../../shared/contracts/task-reference";
import { canCancelTask, canDismissTask } from "./task-presentation";

interface SingleTaskActivity {
  kind: "single";
  key: string;
  task: AppTask;
  nested: boolean;
}

export interface GroupedTaskActivity {
  kind: "group";
  key: string;
  groupKey: string;
  title: string;
  status: TaskStatus;
  scope: TaskReference | undefined;
  statusMessage: string | undefined;
  cancelling: boolean;
  progress: number | undefined;
  tasks: readonly AppTask[];
  taskIds: readonly string[];
  cancellableTaskIds: readonly string[];
  retryableTaskIds: readonly string[];
  dismissibleTaskIds: readonly string[];
  resolvableTaskId: string | undefined;
  expanded: boolean;
}

export type TaskActivity = SingleTaskActivity | GroupedTaskActivity;

function taskGroupKey(task: AppTask): string {
  return [task.producer ?? "", task.scope?.kind ?? "", task.scope?.id ?? "", task.title, task.status].join(
    "\u001f",
  );
}

function isCancellableTask(task: AppTask): boolean {
  return canCancelTask(task.status) && Boolean(task.cancellable);
}

function isRetryableTask(task: AppTask): boolean {
  return (task.status === "failed" || task.status === "attention") && Boolean(task.retryable);
}

function isResolvableTask(task: AppTask): boolean {
  return task.status === "attention" && Boolean(task.resolvable);
}

function firstStatusMessage(tasks: readonly AppTask[]): string | undefined {
  for (const task of tasks) {
    const trimmed = task.statusMessage?.trim();
    if (trimmed) return trimmed;
  }
  return undefined;
}

function averageRunningProgress(tasks: readonly AppTask[]): number | undefined {
  let sum = 0;
  let count = 0;
  for (const task of tasks) {
    if (task.status !== "running" || task.progress === undefined) continue;
    sum += task.progress;
    count += 1;
  }
  return count > 0 ? sum / count : undefined;
}

function summarizeGroup(
  groupKey: string,
  bucket: readonly AppTask[],
  expanded: boolean,
): GroupedTaskActivity {
  const first = bucket[0]!;
  return {
    kind: "group",
    key: `group:${groupKey}`,
    groupKey,
    title: first.title,
    status: first.status,
    scope: first.scope,
    statusMessage: firstStatusMessage(bucket),
    cancelling: bucket.length > 0 && bucket.every((task) => Boolean(task.cancelling)),
    progress: averageRunningProgress(bucket),
    tasks: bucket,
    taskIds: bucket.map((task) => task.id),
    cancellableTaskIds: bucket.filter(isCancellableTask).map((task) => task.id),
    retryableTaskIds: bucket.filter(isRetryableTask).map((task) => task.id),
    dismissibleTaskIds: bucket.filter(canDismissTask).map((task) => task.id),
    resolvableTaskId: bucket.find(isResolvableTask)?.id,
    expanded,
  };
}

/**
 * Collapses homogeneous tasks (same producer, scope, title, and status) into a single summary
 * entry when two or more exist, expanding nested children inline when their group key is active.
 */
export function buildTaskActivities(
  tasks: readonly AppTask[],
  expandedGroupKeys: ReadonlySet<string>,
): TaskActivity[] {
  const buckets = new Map<string, AppTask[]>();
  for (const task of tasks) {
    const key = taskGroupKey(task);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(task);
    else buckets.set(key, [task]);
  }

  const activities: TaskActivity[] = [];
  for (const [groupKey, bucket] of buckets) {
    if (bucket.length === 1) {
      const task = bucket[0]!;
      activities.push({ kind: "single", key: `task:${task.id}`, task, nested: false });
      continue;
    }
    const expanded = expandedGroupKeys.has(groupKey);
    activities.push(summarizeGroup(groupKey, bucket, expanded));
    if (expanded) {
      for (const task of bucket) {
        activities.push({ kind: "single", key: `task:${task.id}`, task, nested: true });
      }
    }
  }
  return activities;
}
