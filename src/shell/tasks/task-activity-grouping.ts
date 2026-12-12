import type { AppTask, TaskStatus } from "../../foundation/tasks/task-model";
import type { TaskReference } from "../../shared/contracts/task-reference";
import { canCancelTask, canDismissTask } from "./task-presentation";

export interface SingleTaskActivity {
  kind: "single";
  key: string;
  task: AppTask;
  nested: boolean;
}

export interface GroupedTaskActivity {
  kind: "group";
  key: string;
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
  return [
    task.producer ?? "",
    task.scope?.kind ?? "",
    task.scope?.id ?? "",
    task.title,
    task.status,
  ].join("\u001f");
}

function summarizeGroup(
  groupKey: string,
  bucket: readonly AppTask[],
  expanded: boolean,
): GroupedTaskActivity {
  const first = bucket[0]!;
  const taskIds: string[] = [];
  const cancellableTaskIds: string[] = [];
  const retryableTaskIds: string[] = [];
  const dismissibleTaskIds: string[] = [];
  let resolvableTaskId: string | undefined;
  let statusMessage: string | undefined;
  let allCancelling = true;
  let progressSum = 0;
  let progressCount = 0;

  for (const task of bucket) {
    taskIds.push(task.id);
    if (canCancelTask(task.status) && task.cancellable) cancellableTaskIds.push(task.id);
    if ((task.status === "failed" || task.status === "attention") && task.retryable) {
      retryableTaskIds.push(task.id);
    }
    if (canDismissTask(task)) dismissibleTaskIds.push(task.id);
    if (!resolvableTaskId && task.status === "attention" && task.resolvable) {
      resolvableTaskId = task.id;
    }
    if (!statusMessage && task.statusMessage?.trim()) statusMessage = task.statusMessage.trim();
    if (!task.cancelling) allCancelling = false;
    if (task.status === "running" && task.progress !== undefined) {
      progressSum += task.progress;
      progressCount += 1;
    }
  }

  return {
    kind: "group",
    key: `group:${groupKey}`,
    title: first.title,
    status: first.status,
    scope: first.scope,
    statusMessage,
    cancelling: allCancelling && bucket.length > 0,
    progress: progressCount > 0 ? progressSum / progressCount : undefined,
    tasks: bucket,
    taskIds,
    cancellableTaskIds,
    retryableTaskIds,
    dismissibleTaskIds,
    resolvableTaskId,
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
