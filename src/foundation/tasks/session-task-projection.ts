import type { Pinia } from "pinia";
import { watch } from "vue";

import type { DesktopTask } from "../../shared/contracts/generated/core/DesktopTask";
import { logDesktopError } from "../desktop/logger";
import { formatErrorDiagnostic } from "../errors/error-format";
import { invokeCommand } from "../ipc/invoke-command";
import { useTaskStore } from "./task-store";

export function installSessionTaskProjection(pinia: Pinia): void {
  const taskStore = useTaskStore(pinia);
  let publication = Promise.resolve();
  watch(
    () =>
      taskStore.tasks
        .filter((task) => !task.durable)
        .map<DesktopTask>(({ id, status, progress, startedAt, scope, subject }) => ({
          id,
          state: status,
          progress: progress === undefined ? null : Math.round(progress),
          startedAt,
          category: "backgroundTask",
          spaceId: scope?.kind === "space" ? scope.id : null,
          spaceTitle: scope?.kind === "space" ? scope.label : null,
          nodeId: subject?.kind === "node" ? subject.id : null,
          conversationId: null,
          batchKey: null,
        })),
    (tasks) => {
      publication = publication
        .then(() => invokeCommand<void>("plugin:desktop|set_session_tasks", { tasks }))
        .catch((reason) =>
          logDesktopError(`Desktop task projection failed: ${formatErrorDiagnostic(reason)}`),
        );
    },
    { deep: true, immediate: true },
  );
}
