import { CircleAlert, CircleCheck, CircleStop, CircleX, Clock3 } from "@lucide/vue";
import { compact } from "es-toolkit";
import type { Component } from "vue";

import type { AppTask, NonRunningTaskStatus, TaskStatus } from "../../foundation/tasks/task-model";

const MAX_TASK_COUNT_BADGE = 99;

const STATUS_LABEL_KEYS = {
  queued: "tasks.status.queued",
  running: "tasks.status.running",
  attention: "tasks.status.attention",
  succeeded: "tasks.status.succeeded",
  failed: "tasks.status.failed",
  cancelled: "tasks.status.cancelled",
} satisfies Record<TaskStatus, string>;

const STATUS_CLASS_BY_STATUS = {
  queued: "text-fg-tertiary",
  running: "text-fg-accent",
  attention: "text-fg-tertiary",
  succeeded: "text-fg-success",
  failed: "text-fg-danger",
  cancelled: "text-fg-tertiary",
} satisfies Record<TaskStatus, string>;

const STATUS_ICON_BY_STATUS = {
  queued: Clock3,
  attention: CircleAlert,
  succeeded: CircleCheck,
  failed: CircleX,
  cancelled: CircleStop,
} satisfies Record<NonRunningTaskStatus, Component>;

const STATUS_ICON_CLASS_BY_STATUS = {
  queued: "text-fg-tertiary",
  attention: "text-fg-secondary",
  succeeded: "text-fg-success",
  failed: "text-fg-danger",
  cancelled: "text-fg-secondary",
} satisfies Record<NonRunningTaskStatus, string>;

export function formatTaskCountBadge(count: number): string {
  return count > MAX_TASK_COUNT_BADGE ? `${MAX_TASK_COUNT_BADGE}+` : String(count);
}

export function taskStatusBadge(status: TaskStatus, t: (key: string) => string, progress?: number): string {
  return status === "running" && progress !== undefined
    ? `${Math.round(progress)}%`
    : t(STATUS_LABEL_KEYS[status]);
}

export function taskStatusClass(status: TaskStatus): string {
  return STATUS_CLASS_BY_STATUS[status];
}

export function taskStatusIcon(status: NonRunningTaskStatus): Component {
  return STATUS_ICON_BY_STATUS[status];
}

export function taskStatusIconClass(status: NonRunningTaskStatus): string {
  return STATUS_ICON_CLASS_BY_STATUS[status];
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

export function taskStatusMessage(
  task: { title: string; statusMessage?: string | undefined },
  statusBadge: string,
): string | undefined {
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
