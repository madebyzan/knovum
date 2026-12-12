import type { Awaitable } from "@vueuse/core";

import type { DesktopTaskState } from "../../shared/contracts/generated/core/DesktopTaskState";
import type { TaskReference } from "../../shared/contracts/task-reference";

export type TaskStatus = DesktopTaskState;

/** Statuses where work is still queued or actively executing. */
type InFlightTaskStatus = Extract<TaskStatus, "queued" | "running">;

/** Statuses that have not yet settled and still accept progress updates or cancellation. */
export type ActiveTaskStatus = Extract<TaskStatus, "queued" | "running" | "attention">;

/** Statuses that can be retried when a retry handler is available. */
export type RetryableTaskStatus = Extract<TaskStatus, "failed" | "attention">;

/** Final non-error statuses that count toward trimmable terminal history. */
type TerminalTaskStatus = Extract<TaskStatus, "succeeded" | "cancelled">;

/** Every status except actively running (used for settled transitions and static status icons). */
export type NonRunningTaskStatus = Exclude<TaskStatus, "running">;

/** A single-task side effect (cancel, open, resolve, dismiss) that may complete sync or async. */
export type TaskAction = () => Awaitable<void>;

export function isInFlightTaskStatus(status: TaskStatus): status is InFlightTaskStatus {
  return status === "queued" || status === "running";
}

export function isUnsettledTaskStatus(status: TaskStatus): status is ActiveTaskStatus {
  return status === "queued" || status === "running" || status === "attention";
}

export function isRetryableTaskStatus(status: TaskStatus): status is RetryableTaskStatus {
  return status === "failed" || status === "attention";
}

export function isTerminalTaskStatus(status: TaskStatus): status is TerminalTaskStatus {
  return status === "succeeded" || status === "cancelled";
}

export function isCancellableTask(task: Pick<AppTask, "status" | "cancellable">): boolean {
  return isUnsettledTaskStatus(task.status) && Boolean(task.cancellable);
}

export function isRetryableTask(task: Pick<AppTask, "status" | "retryable">): boolean {
  return isRetryableTaskStatus(task.status) && Boolean(task.retryable);
}

export function isResolvableTask(task: Pick<AppTask, "status" | "resolvable">): boolean {
  return task.status === "attention" && Boolean(task.resolvable);
}

export function isDismissibleTask(task: Pick<AppTask, "status" | "durable" | "dismissible">): boolean {
  return (
    !isInFlightTaskStatus(task.status) &&
    (!task.durable || isTerminalTaskStatus(task.status) || Boolean(task.dismissible))
  );
}

export interface AppTask {
  id: string;
  title: string;
  status: TaskStatus;
  progress?: number;
  statusMessage?: string;
  startedAt: number;
  cancellable?: boolean;
  cancelling?: boolean;
  retryable?: boolean;
  dismissible?: boolean;
  openable?: boolean;
  /** A waiting task offers to take the person to what it is waiting for. */
  resolvable?: boolean;
  producer?: string;
  durable?: boolean;
  scope?: TaskReference;
  subject?: TaskReference;
  /**
   * Whether the Task Center shows this work. It lists what has nowhere else to be watched; work
   * with its own surface — a conversation Run, watched in the conversation it is answering, with
   * its own status, stop button and failure — would only be a second, worse copy of that surface.
   *
   * Unlisted work is still work in flight: it counts as running, so an update restart waits for it.
   */
  listed?: boolean;
}
