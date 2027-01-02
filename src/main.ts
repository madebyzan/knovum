import { VueQueryPlugin } from "@tanstack/vue-query";
import { createPinia } from "pinia";
import { createApp } from "vue";

import { installContextMenuPolicy } from "./app/context-menu-policy";
import { installLinkPolicy } from "./app/link-policy";
import { installNavigationPolicy } from "./app/navigation-policy";
import { getHostPlatform } from "./foundation/desktop/host-platform";
import { logDesktopError } from "./foundation/desktop/logger";
import { formatErrorDiagnostic } from "./foundation/errors/error-format";
import { i18n } from "./foundation/i18n/instance";
import { invokeCommand } from "./foundation/ipc/invoke-command";

// oxlint-disable-next-line import/no-unassigned-import
import "./styles/app.css";

async function start(): Promise<void> {
  installContextMenuPolicy();
  installLinkPolicy({
    onNodeLink: async (nodeId) => {
      const { navigateToSpaceNode } = await import("./features/spaces/space-startup");
      const navigated = await navigateToSpaceNode(nodeId);
      if (!navigated) {
        const { toast } = await import("./shared/ui/toast");
        toast.error(i18n.global.t("spaces.richtext.link.openFailed"));
      }
    },
  });
  installNavigationPolicy();
  document.documentElement.dataset.platform = getHostPlatform();
  if (globalThis.matchMedia?.("(prefers-color-scheme: dark)").matches) {
    document.documentElement.dataset.theme = "dark";
  }

  if (import.meta.env.MODE === "e2e") {
    await import("@wdio/tauri-plugin");
    const { emitEventToCurrentWindow } = await import("./foundation/ipc/listen-event");
    const { tauriEvents } = await import("./shared/contracts/generated/core/tauri-events");
    Object.defineProperty(globalThis, "__knovumE2eBridge", {
      value: Object.freeze({
        runCommand: (commandId: string) => emitEventToCurrentWindow(tauriEvents.commandsRun, commandId),
      }),
      configurable: false,
      enumerable: false,
      writable: false,
    });
  }

  const [{ bootstrap }, { router }, { queryClient }, { default: App }] = await Promise.all([
    import("./app/bootstrap"),
    import("./app/router"),
    import("./foundation/query/query-client"),
    import("./KnovumApp.vue"),
  ]);
  const pinia = createPinia();

  document.documentElement.dataset.surface = "app";
  const app = createApp(App);
  app.config.errorHandler = (err, _instance, info) => {
    void logDesktopError(`Uncaught Vue application error (${info}): ${formatErrorDiagnostic(err)}`);
  };
  app.use(pinia);
  app.use(i18n);
  app.use(VueQueryPlugin, { queryClient });
  app.use(router);
  app.mount("#app");
  void bootstrap(pinia, router);
}

void start().catch(async (reason: unknown) => {
  const diagnostic = formatErrorDiagnostic(reason);
  await Promise.allSettled([
    invokeCommand("plugin:desktop|fail_startup", { reason: diagnostic.slice(0, 4096) }),
    logDesktopError(`Application entry failed: ${diagnostic}`),
  ]);
});
