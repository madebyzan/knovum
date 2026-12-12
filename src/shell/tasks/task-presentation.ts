import { CircleAlert, CircleCheck, CircleStop, CircleX, Clock3 } from "@lucide/vue";
import { compact } from "es-toolkit";

import type { AppTask, TaskStatus } from "../../foundation/tasks/task-model";

export const MAX_TASK_COUNT_BADGE = 99;

const STATUS_LABEL_KEYS = {
  queued: "tasks.status.queued",
  running: "tasks.status.running",
  attention: "tasks.status.attention",
  succeeded: "tasks.status.succeeded",
  failed: "tasks.status.failed",
  cancelled: "tasks.status.cancelled",
} satisfies Record<TaskStatus, string>;

export function formatTaskCountBadge(count: number): string {
  return count > MAX_TASK_COUNT_BADGE ? `${MAX_TASK_COUNT_BADGE}+` : String(count);
}

export function taskStatusBadge(status: TaskStatus, t: (key: string) => string, progress?: number): string {
  return status === "running" && progress !== undefined
    ? `${Math.round(progress)}%`
    : t(STATUS_LABEL_KEYS[status]);
}

export function isActiveTask(status: TaskStatus): boolean {
  return status === "queued" || status === "running";
}

export function canCancelTask(status: TaskStatus): boolean {
  return isActiveTask(status) || status === "attention";
}

export function isTerminalTask(status: TaskStatus): boolean {
  return status === "succeeded" || status === "cancelled";
}

export function canDismissTask(task: AppTask): boolean {
  return (
    !isActiveTask(task.status) && (!task.durable || isTerminalTask(task.status) || Boolean(task.dismissible))
  );
}

export function taskStatusClass(status: TaskStatus): string {
  if (status === "failed") return "text-fg-danger";
  if (status === "succeeded") return "text-fg-success";
  if (status === "running") return "text-fg-accent";
  return "text-fg-tertiary";
}

export function taskStatusIcon(status: TaskStatus) {
  switch (status) {
    case "queued":
      return Clock3;
    case "attention":
      return CircleAlert;
    case "succeeded":
      return CircleCheck;
    case "cancelled":
      return CircleStop;
    case "failed":
    default:
      return CircleX;
  }
}

export function taskStatusIconClass(status: TaskStatus): string {
  switch (status) {
    case "succeeded":
      return "text-fg-success";
    case "failed":
      return "text-fg-danger";
    case "attention":
    case "cancelled":
      return "text-fg-secondary";
    case "queued":
    default:
      return "text-fg-tertiary";
  }
}

interface TaskSubtitleParts {
  scope: string | undefined;
  subjectType: string | undefined;
  subjectLabel: string | undefined;
}

function distinctPart(value: string | undefined, seen: Set<string>): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed || seen.has(trimmed)) return undefined;
  seen.add(trimmed);
  return trimmed;
}

function taskSubtitleParts(task: AppTask): TaskSubtitleParts {
  const seen = new Set<string>();
  distinctPart(task.title, seen);
  const scope = distinctPart(task.scope?.label, seen);
  const subjectType = distinctPart(task.subject?.typeLabel, seen);
  const subjectLabel = distinctPart(task.subject?.label, seen);
  return { scope, subjectType, subjectLabel };
}

export function taskSubtitle(task: AppTask): string | undefined {
  const { scope, subjectType, subjectLabel } = taskSubtitleParts(task);
  const parts = compact([scope, subjectType, subjectLabel]);
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

export function taskStatusMessage(task: AppTask, statusBadge: string): string | undefined {
  const message = task.statusMessage?.trim();
  if (!message) return undefined;
  if (message === statusBadge.trim() || message === task.title.trim()) return undefined;
  return message;
}

export interface TaskActivityPresentation {
  task: AppTask;
  badge: string;
  subtitle: string | undefined;
  scope: string | undefined;
  subject: string | undefined;
  statusMessage: string | undefined;
}

export function describeTaskActivity(task: AppTask, t: (key: string) => string): TaskActivityPresentation {
  const badge = taskStatusBadge(task.status, t, task.progress);
  const parts = taskSubtitleParts(task);
  const subject = compact([parts.subjectType, parts.subjectLabel]).join(" · ");
  return {
    task,
    badge,
    subtitle: taskSubtitle(task),
    scope: parts.scope,
    subject: subject || undefined,
    statusMessage: taskStatusMessage(task, badge),
  };
}
