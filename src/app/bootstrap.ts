import type { Pinia } from "pinia";
import { nextTick } from "vue";
import type { Router } from "vue-router";

import { installAiSettingsNavigation } from "../foundation/ai/ai-settings-navigation";
import { useAnalyticsPreferencesStore } from "../foundation/analytics/analytics-preferences";
import { useBootstrapStore } from "../foundation/desktop/bootstrap-store";
import { logDesktopError } from "../foundation/desktop/logger";
import { installWindowActivityState } from "../foundation/desktop/window-activity";
import { formatErrorDiagnostic } from "../foundation/errors/error-format";
import { invokeCommand } from "../foundation/ipc/invoke-command";
import { initializeExitCoordination } from "../foundation/lifecycle/window-close-coordinator";
import { usePreferencesStore } from "../foundation/preferences/preferences-store";
import { restoreResourcePreparationTasks } from "../foundation/runtime/resource-preparation";
import { useShortcutsStore } from "../foundation/shortcuts/shortcut-store";
import { installSessionTaskProjection } from "../foundation/tasks/session-task-projection";
import { installRuntimeDiagnostics } from "./runtime-diagnostics";
import { installSettingsPersistence } from "./settings-persistence";
import { installWorkspaceSessionPersistence, restoreWorkspaceSession } from "./workspace-session";

export async function bootstrap(pinia: Pinia, router: Router): Promise<void> {
  const state = useBootstrapStore(pinia);
  installAiSettingsNavigation(async (pane) => {
    await router.push({ name: "settings", query: { pane } });
  });

  try {
    await invokeCommand("plugin:backup|await_maintenance");
    installSettingsPersistence(pinia);
    installRuntimeDiagnostics();
    installSessionTaskProjection(pinia);
    void restoreResourcePreparationTasks(pinia).catch((reason) =>
      logDesktopError(`Failed to restore resource preparation tasks: ${formatErrorDiagnostic(reason)}`),
    );
    const preferences = usePreferencesStore(pinia);
    const analytics = useAnalyticsPreferencesStore(pinia);
    await Promise.all([
      invokeCommand("plugin:ai|await_runtime"),
      invokeCommand("plugin:spaces|await_space_runtime"),
      initializeExitCoordination(),
      preferences.load(),
      useShortcutsStore(pinia).load(),
      installWindowActivityState(),
    ]);
    void analytics
      .load()
      .then(() => analytics.recordAppStarted())
      .catch((reason) => logDesktopError(`Failed to initialize analytics: ${formatErrorDiagnostic(reason)}`));
    await restoreWorkspaceSession(router, { restorePrevious: preferences.restorePreviousWorkspace });
    await router.isReady();
    installWorkspaceSessionPersistence(router);
    state.ready();
    await nextTick();
  } catch (reason) {
    state.fail(reason);
    await logDesktopError(formatErrorDiagnostic(reason));
  } finally {
    try {
      await invokeCommand("plugin:desktop|open_main_window");
    } catch (reason) {
      await logDesktopError(`Failed to reveal main window: ${formatErrorDiagnostic(reason)}`);
    }
  }
}
