import { defineAsyncComponent } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import { toast } from "vue-sonner";

import { normalizeSettingsPaneQuery } from "../features/settings/settings-route";
import { commitSpacesNavigation } from "../features/spaces/space-startup";
import { logDesktopError } from "../foundation/desktop/logger";
import { formatErrorDiagnostic, getErrorMessage } from "../foundation/errors/error-format";
import { isApplicationLeaveCancelled } from "../shared/contracts/application-leave";
import { returnToWorkspace } from "./workspace-session";

const voiceLibraryComponent = defineAsyncComponent(
  () => import("../features/voices/VoiceLibrarySettings.vue"),
);
const extensionsComponent = defineAsyncComponent(
  () => import("../features/extensions/AgentExtensionsSettings.vue"),
);

export const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: "/", redirect: "/spaces" },
    {
      path: "/spaces",
      name: "spaces",
      component: () => import("../features/spaces/SpaceView.vue"),
    },
    {
      path: "/settings",
      name: "settings",
      component: () => import("../features/settings/SettingsView.vue"),
      beforeEnter: (to) => {
        const { rawPane, pane } = normalizeSettingsPaneQuery(to.query.pane);
        if (rawPane === pane) return true;
        return { path: to.path, query: { ...to.query, pane }, replace: true };
      },
      props: () => ({
        voiceLibraryComponent,
        extensionsComponent,
        returnToWorkspace: () => returnToWorkspace(router),
      }),
    },
    {
      path: "/publishing",
      name: "publishing",
      component: () => import("../features/spaces/SpacePublishingView.vue"),
      props: () => ({
        returnToWorkspace: () => returnToWorkspace(router),
      }),
    },
    { path: "/:pathMatch(.*)*", redirect: "/spaces" },
  ],
});
router.beforeEach(async (to, from) => {
  if (from.name !== "spaces" || to.name === "spaces") return true;
  try {
    await commitSpacesNavigation();
    return true;
  } catch (error) {
    if (!isApplicationLeaveCancelled(error)) {
      void logDesktopError(`Space commit prevented navigation: ${formatErrorDiagnostic(error)}`);
      toast.error(getErrorMessage(error));
    }
    return false;
  }
});
