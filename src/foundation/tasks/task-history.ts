import type { Ref } from "vue";

import { isTerminalTaskStatus, type AppTask } from "./task-model";

const TASK_HISTORY_LIMIT = 50;

export function trimTaskHistory(tasks: Ref<AppTask[]>, remove: (taskId: string) => void) {
  const terminal = tasks.value.filter((task) => isTerminalTaskStatus(task.status));
  for (const { id } of terminal.slice(TASK_HISTORY_LIMIT)) remove(id);
}
