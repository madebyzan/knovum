import { isNil } from "es-toolkit";
import pLimit from "p-limit";
import { defineStore } from "pinia";
import { reactive } from "vue";
import { z } from "zod";

import type { GlobalShortcutAction } from "../../shared/contracts/generated/core/GlobalShortcutAction";
import type { GlobalShortcutStatus } from "../../shared/contracts/generated/core/GlobalShortcutStatus";
import { createDesktopStore } from "../desktop/key-value-store";
import { logDesktopError } from "../desktop/logger";
import { formatErrorDiagnostic } from "../errors/error-format";
import { invokeCommand } from "../ipc/invoke-command";
import { shortcutSettingsSchema, type ShortcutSettings } from "./schema/shortcut-settings";
import { toGlobalAccelerator } from "./shortcut-chord";

const SETTINGS_FILE = "settings.json";
const SETTING_KEY = "shortcuts";
const SETTINGS_SCHEMA_VERSION = 1;
const GLOBAL_ACTIONS: readonly GlobalShortcutAction[] = ["dictation", "quick-capture"];
const settingsStore = createDesktopStore(SETTINGS_FILE, { autoSave: false });
const serialize = pLimit(1);

function decodeShortcutSettings(raw: unknown): ShortcutSettings {
  return z
    .object({ schemaVersion: z.literal(SETTINGS_SCHEMA_VERSION), value: shortcutSettingsSchema })
    .strict()
    .parse(raw).value;
}

export const useShortcutsStore = defineStore("shortcuts", () => {
  const customShortcuts = reactive<Record<string, string>>({});
  const globalStatuses = reactive<Partial<Record<GlobalShortcutAction, GlobalShortcutStatus>>>({});
  let loaded = false;

  function applyGlobalStatus(status: GlobalShortcutStatus) {
    globalStatuses[status.action] = status;
  }

  async function load() {
    return serialize(async () => {
      try {
        const raw = await settingsStore.get<unknown>(SETTING_KEY);
        if (!isNil(raw)) {
          const decoded = decodeShortcutSettings(raw);
          for (const key of Object.keys(customShortcuts)) delete customShortcuts[key];
          Object.assign(customShortcuts, decoded.custom);
        }
      } catch (error) {
        void logDesktopError(`Failed to load shortcut preferences: ${formatErrorDiagnostic(error)}`);
      }
      try {
        const statuses = await invokeCommand<GlobalShortcutStatus[]>("plugin:desktop|list_global_shortcuts");
        for (const status of statuses) {
          applyGlobalStatus(status);
        }
        const customGlobalEntries = GLOBAL_ACTIONS.flatMap((action) => {
          const custom = customShortcuts[action];
          return custom ? [{ action, custom }] : [];
        });
        const synced = await Promise.all(
          customGlobalEntries.map(({ action, custom }) =>
            invokeCommand<GlobalShortcutStatus>("plugin:desktop|set_global_shortcut", {
              action,
              shortcut: toGlobalAccelerator(custom),
            }),
          ),
        );
        for (const status of synced) applyGlobalStatus(status);
      } catch (error) {
        void logDesktopError(`Failed to sync global shortcuts: ${formatErrorDiagnostic(error)}`);
      }
      loaded = true;
    });
  }

  async function persist(): Promise<void> {
    const value: ShortcutSettings = { custom: { ...customShortcuts } };
    await settingsStore.set(SETTING_KEY, { schemaVersion: SETTINGS_SCHEMA_VERSION, value });
    await settingsStore.save();
  }

  function getEffectiveShortcut(commandId: string, defaultShortcut?: string): string | undefined {
    return customShortcuts[commandId] ?? defaultShortcut;
  }

  function isCustomized(commandId: string): boolean {
    return commandId in customShortcuts;
  }

  async function setCustomShortcut(commandId: string, chord: string) {
    customShortcuts[commandId] = chord;
    await persist();
  }

  async function resetCustomShortcut(commandId: string) {
    if (commandId in customShortcuts) {
      delete customShortcuts[commandId];
      await persist();
    }
  }

  async function setGlobalShortcut(action: GlobalShortcutAction, chord: string) {
    const status = await invokeCommand<GlobalShortcutStatus>("plugin:desktop|set_global_shortcut", {
      action,
      shortcut: toGlobalAccelerator(chord),
    });
    if (status.registered) {
      applyGlobalStatus(status);
      customShortcuts[action] = chord;
      await persist();
    } else if (!globalStatuses[action]?.registered) {
      applyGlobalStatus(status);
    }
    return status;
  }

  async function resetGlobalShortcut(action: GlobalShortcutAction) {
    const status = await invokeCommand<GlobalShortcutStatus>("plugin:desktop|reset_global_shortcut", {
      action,
    });
    applyGlobalStatus(status);
    delete customShortcuts[action];
    await persist();
    return status;
  }

  async function resetAll() {
    for (const key of Object.keys(customShortcuts)) delete customShortcuts[key];
    await persist();
    const statuses = await Promise.all(
      GLOBAL_ACTIONS.map((action) =>
        invokeCommand<GlobalShortcutStatus>("plugin:desktop|reset_global_shortcut", {
          action,
        }).catch(() => undefined),
      ),
    );
    for (const status of statuses) {
      if (status) applyGlobalStatus(status);
    }
  }

  return {
    customShortcuts,
    globalStatuses,
    loaded: () => loaded,
    load,
    getEffectiveShortcut,
    isCustomized,
    setCustomShortcut,
    resetCustomShortcut,
    setGlobalShortcut,
    resetGlobalShortcut,
    resetAll,
  };
});
