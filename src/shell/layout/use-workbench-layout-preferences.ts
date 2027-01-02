import { debounce } from "es-toolkit";
import { onScopeDispose, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import { logDesktopError } from "../../foundation/desktop/logger";
import { formatErrorDiagnostic } from "../../foundation/errors/error-format";
import { usePreferencesStore } from "../../foundation/preferences/preferences-store";
import { preferenceDefaults } from "../../shared/contracts/generated/core/contract-values";
import { toast } from "../../shared/ui/toast";
import { PANEL_MOTION } from "./workspace-edges";

const PERSIST_DEBOUNCE_MS = PANEL_MOTION.durationMs + 60;

export function useWorkbenchLayoutPreferences() {
  const { t } = useI18n();
  const preferences = usePreferencesStore();
  const restore = preferences.restorePreviousWorkspace;
  const sidebarPinned = shallowRef(
    restore ? preferences.workbench.sidebarVisible : preferenceDefaults.workbench.sidebarVisible,
  );
  const sidebarWidthPx = shallowRef(preferences.workbench.sidebarWidthPx);
  const rightSidebarOpen = shallowRef(
    restore ? preferences.workbench.rightSidebarVisible : preferenceDefaults.workbench.rightSidebarVisible,
  );
  const rightSidebarWidthPx = shallowRef(preferences.workbench.rightSidebarWidthPx);

  function commitPersist() {
    void preferences
      .setWorkbenchLayout({
        sidebarVisible: sidebarPinned.value,
        sidebarWidthPx: sidebarWidthPx.value,
        rightSidebarVisible: rightSidebarOpen.value,
        rightSidebarWidthPx: rightSidebarWidthPx.value,
      })
      .catch((error) => {
        toast.error(t("shell.layout.saveFailed"), { id: "workbench-layout-save-failed" });
        return logDesktopError(`Failed to save workbench layout: ${formatErrorDiagnostic(error)}`);
      });
  }

  /** Defer Tauri settings.json IPC until after the 240ms sidebar slide settles so frame 0 stays unobstructed. */
  const schedulePersist = debounce(commitPersist, PERSIST_DEBOUNCE_MS);
  const persist = () => schedulePersist();

  onScopeDispose(() => schedulePersist.flush());

  return { sidebarPinned, sidebarWidthPx, rightSidebarOpen, rightSidebarWidthPx, persist };
}
