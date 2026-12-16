import { error as logError } from "@tauri-apps/plugin-log";
import { onScopeDispose, shallowRef } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { formatErrorDiagnostic } from "../../foundation/errors/error-format";
import { usePreferencesStore } from "../../foundation/preferences/preferences-store";
import { preferenceDefaults } from "../../shared/contracts/generated/core/contract-values";
import { PANEL_MOTION } from "./use-workspace-edges";

const PERSIST_DEBOUNCE_MS = PANEL_MOTION.durationMs + 60;

export function useWorkbenchLayoutPreferences() {
  const { t } = useI18n();
  const preferences = usePreferencesStore();
  const restore = preferences.restorePreviousWorkspace;
  const sidebarPinned = shallowRef(
    restore ? preferences.workbench.sidebarVisible : preferenceDefaults.workbench.sidebarVisible,
  );
  const sidebarWidth = shallowRef(preferences.workbench.sidebarWidth);
  const rightSidebarOpen = shallowRef(
    restore ? preferences.workbench.rightSidebarVisible : preferenceDefaults.workbench.rightSidebarVisible,
  );
  const rightSidebarWidth = shallowRef(preferences.workbench.rightSidebarWidth);
  let persistTimer: ReturnType<typeof setTimeout> | undefined;

  function commitPersist() {
    if (persistTimer !== undefined) {
      clearTimeout(persistTimer);
      persistTimer = undefined;
    }
    void preferences
      .setWorkbenchLayout({
        sidebarVisible: sidebarPinned.value,
        sidebarWidth: sidebarWidth.value,
        rightSidebarVisible: rightSidebarOpen.value,
        rightSidebarWidth: rightSidebarWidth.value,
      })
      .catch((error) => {
        toast.error(t("shell.layout.saveFailed"), { id: "workbench-layout-save-failed" });
        return logError(`Failed to save workbench layout: ${formatErrorDiagnostic(error)}`);
      });
  }

  /** Defer Tauri settings.json IPC until after the 240ms sidebar slide settles so frame 0 stays unobstructed. */
  function persist() {
    if (persistTimer !== undefined) clearTimeout(persistTimer);
    persistTimer = setTimeout(commitPersist, PERSIST_DEBOUNCE_MS);
  }

  onScopeDispose(() => {
    if (persistTimer !== undefined) commitPersist();
  });

  return { sidebarPinned, sidebarWidth, rightSidebarOpen, rightSidebarWidth, persist };
}
