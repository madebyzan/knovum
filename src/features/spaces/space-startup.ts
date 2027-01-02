import type { Pinia } from "pinia";

import { registerSpaceRunHost } from "../../foundation/runs/resource-run-observation";
import { useSpaceStore } from "./session/space-store";

export function registerSpacesRunHost() {
  return registerSpaceRunHost(() => useSpaceStore());
}

export { navigateToSpaceNode } from "./session/node-navigation";

export function commitSpacesNavigation() {
  return useSpaceStore().commitWorkspaceNavigation();
}

export function prepareSpacesWorkspace(pinia: Pinia, inboxTitle: string, restorePreviousWorkspace: boolean) {
  return useSpaceStore(pinia).initialize(inboxTitle, restorePreviousWorkspace);
}
