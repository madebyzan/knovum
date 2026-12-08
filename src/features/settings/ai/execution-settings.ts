import { cloneDeep } from "es-toolkit";

import { useAiSettingsStore } from "../../../foundation/ai/ai-settings-store";
import { mutateAiSettings } from "../../../foundation/ai/settings-mutations";
import type { AiRoutingDefaults } from "../../../shared/contracts/generated/ai/AiRoutingDefaults";
import type { ExternalAgentKind } from "../../../shared/contracts/generated/ai/ExternalAgentKind";
import type { TaskTarget } from "../../../shared/contracts/generated/ai/TaskTarget";

export function setDefaultExecutionTarget(
  key: keyof AiRoutingDefaults,
  target: TaskTarget | null,
): Promise<void> {
  return mutateAiSettings(async () => {
    const store = useAiSettingsStore();
    const previous = store.settings.defaults[key];
    store.settings.defaults[key] = target;
    try {
      await store.flush();
    } catch (error) {
      store.settings.defaults[key] = previous;
      throw error;
    }
  });
}

export function enableExternalAgent(kind: ExternalAgentKind): Promise<void> {
  return setExternalAgentEnabled(kind, true);
}

export function disableExternalAgent(kind: ExternalAgentKind): Promise<void> {
  return setExternalAgentEnabled(kind, false);
}

function setExternalAgentEnabled(kind: ExternalAgentKind, enabled: boolean): Promise<void> {
  return mutateAiSettings(async () => {
    const store = useAiSettingsStore();
    const previousAgents = cloneDeep(store.settings.desktopAgents);
    const previousDefaults = cloneDeep(store.settings.defaults);
    const index = store.settings.desktopAgents.findIndex((agent) => agent.kind === kind);
    if (enabled && index === -1) store.settings.desktopAgents.push({ kind, enabled: true });
    else if (!enabled && index >= 0) {
      store.settings.desktopAgents.splice(index, 1);
      for (const purpose of Object.keys(store.settings.defaults) as Array<
        keyof typeof store.settings.defaults
      >) {
        const target = store.settings.defaults[purpose];
        if (target?.type === "agent" && target.runtimeKind === kind) store.settings.defaults[purpose] = null;
      }
    }
    try {
      await store.flush();
    } catch (error) {
      store.settings.desktopAgents = previousAgents;
      store.settings.defaults = previousDefaults;
      throw error;
    }
  });
}
