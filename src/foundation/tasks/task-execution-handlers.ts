import type { TaskAction } from "./task-model";

export class TaskExecutionHandlers {
  readonly #cancellationByTaskId = new Map<string, TaskAction>();
  readonly #openerByTaskId = new Map<string, TaskAction>();
  readonly #resolverByTaskId = new Map<string, TaskAction>();

  delete(taskId: string) {
    this.#cancellationByTaskId.delete(taskId);
    this.#openerByTaskId.delete(taskId);
    this.#resolverByTaskId.delete(taskId);
  }

  setCancellation(taskId: string, handler?: TaskAction) {
    if (handler) this.#cancellationByTaskId.set(taskId, handler);
    else this.#cancellationByTaskId.delete(taskId);
  }

  cancellation(taskId: string) {
    return this.#cancellationByTaskId.get(taskId);
  }

  deleteCancellation(taskId: string) {
    this.#cancellationByTaskId.delete(taskId);
  }

  setOpen(taskId: string, handler?: TaskAction) {
    if (handler) this.#openerByTaskId.set(taskId, handler);
    else this.#openerByTaskId.delete(taskId);
  }

  open(taskId: string) {
    return this.#openerByTaskId.get(taskId)?.();
  }

  setResolve(taskId: string, handler?: TaskAction) {
    if (handler) this.#resolverByTaskId.set(taskId, handler);
    else this.#resolverByTaskId.delete(taskId);
  }

  resolve(taskId: string) {
    return this.#resolverByTaskId.get(taskId)?.();
  }

  clear() {
    this.#cancellationByTaskId.clear();
    this.#openerByTaskId.clear();
    this.#resolverByTaskId.clear();
  }
}
