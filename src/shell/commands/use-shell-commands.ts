import { computed, onMounted, onUnmounted, toValue, watch, watchEffect, type MaybeRefOrGetter } from "vue";
import { useI18n } from "vue-i18n";

import { bindCommandShortcuts, commandShortcutSignature } from "../../foundation/commands/command-shortcuts";
import { registerAppCommands, runAppCommandById } from "../../foundation/commands/run-app-command";
import { logDesktopError } from "../../foundation/desktop/logger";
import { formatErrorDiagnostic } from "../../foundation/errors/error-format";
import { listenEvent } from "../../foundation/ipc/listen-event";
import { createAsyncDisposer } from "../../foundation/lifecycle/async-disposer";
import { useShortcutsStore } from "../../foundation/shortcuts/shortcut-store";
import { canCheckForUpdate } from "../../foundation/updates/update-presentation";
import { useUpdateStore } from "../../foundation/updates/update-store";
import type { AppCommand } from "../../shared/contracts/app-command";
import { tauriEvents } from "../../shared/contracts/generated/core/tauri-events";
import type { WorkspaceDefinition } from "../../shared/contracts/workspace-definition";
import { createShellCommands } from "./commands";

interface ShellCommandControllerOptions {
  workspace: WorkspaceDefinition;
  workspaceActive: MaybeRefOrGetter<boolean>;
  workspaceCommands: MaybeRefOrGetter<readonly AppCommand[]>;
  openCommandPalette: () => void;
  openSettings: (pane?: string) => void;
  openShortcuts: () => void;
  toggleSidebar: () => void;
  toggleRightSidebar: () => void;
}

export function useShellCommands(options: ShellCommandControllerOptions) {
  const { t } = useI18n();
  const shortcutsStore = useShortcutsStore();
  const updateStore = useUpdateStore();

  function checkForUpdates() {
    options.openSettings("about");
    if (canCheckForUpdate(updateStore.state) && !updateStore.requestPending) {
      void updateStore.check().catch((error) => {
        void logDesktopError(`Application update check failed: ${formatErrorDiagnostic(error)}`);
      });
    }
  }

  const commands = computed(() =>
    createShellCommands(options.workspace, {
      workspaceActive: toValue(options.workspaceActive),
      workspaceCommands: toValue(options.workspaceCommands),
      actions: {
        openCommandPalette: options.openCommandPalette,
        openSettings: () => options.openSettings(),
        checkForUpdates,
        openShortcuts: options.openShortcuts,
        toggleSidebar: options.toggleSidebar,
        toggleRightSidebar: options.toggleRightSidebar,
      },
      labels: {
        editingLabelByCommand: {
          undo: t("common.undo"),
          redo: t("common.redo"),
          cut: t("common.cut"),
          copy: t("common.copy"),
          paste: t("common.paste"),
          "select-all": t("common.selectAll"),
        },
        settings: t("common.settings"),
        checkForUpdates: t("updates.check.action"),
        commandPalette: t("shell.commands.title"),
        shortcuts: t("shell.shortcuts.title"),
        toggleSidebar: t("shell.layout.toggleSidebar"),
        toggleRightSidebar: t("shell.layout.toggleRightSidebar"),
      },
    }),
  );

  const menuCommandListener = createAsyncDisposer();
  const shortcutSignature = computed(() =>
    commandShortcutSignature(commands.value, shortcutsStore.getEffectiveShortcut),
  );
  watchEffect((cleanup) => cleanup(registerAppCommands(commands.value)));
  watch(
    shortcutSignature,
    (_next, _prev, cleanup) =>
      cleanup(bindCommandShortcuts(() => commands.value, shortcutsStore.getEffectiveShortcut)),
    { immediate: true },
  );
  onMounted(() => {
    void menuCommandListener
      .attach(listenEvent(tauriEvents.commandsRun, (commandId) => runAppCommandById(commandId)))
      .catch(
        (error) =>
          void logDesktopError(`Failed to register menu command listener: ${formatErrorDiagnostic(error)}`),
      );
  });
  onUnmounted(menuCommandListener.dispose);

  return commands;
}
