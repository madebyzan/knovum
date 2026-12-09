import { compact, uniq } from "es-toolkit";
import { storeToRefs } from "pinia";
import { computed } from "vue";

import { useAiSettingsStore } from "../../../foundation/ai/ai-settings-store";
import type { TaskTarget } from "../../../shared/contracts/generated/ai/TaskTarget";

export function useProtectedExecutionTargets() {
  const { settings } = storeToRefs(useAiSettingsStore());
  const targets = computed<TaskTarget[]>(() => compact(Object.values(settings.value.defaults)));

  return {
    protectedConnectionIds: computed(() =>
      uniq(targets.value.filter((target) => target.type === "model").map(({ connectionId }) => connectionId)),
    ),
  };
}
