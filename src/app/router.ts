import { defineAsyncComponent } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";

import { normalizeSettingsPaneQuery } from "../features/settings/settings-route";
import { commitSpacesNavigation } from "../features/spaces/space-startup";
import { logDesktopError } from "../foundation/desktop/logger";
import { formatErrorDiagnostic, getErrorMessage } from "../foundation/errors/error-format";
import { isApplicationLeaveCancelled } from "../shared/contracts/application-leave";
import { toast } from "../shared/ui/toast";
import { returnToWorkspace } from "./workspace-session";

const voiceLibraryComponent = defineAsyncComponent(
  () => import("../features/voices/VoiceLibrarySettings.vue"),
);
const extensionsComponent = defineAsyncComponent(
  () => import("../features/extensions/AgentExtensionsSettings.vue"),
);
const localGatewayComponent = defineAsyncComponent(
  () => import("../features/local-gateway/LocalGatewaySettingsPane.vue"),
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
        localGatewayComponent,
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
