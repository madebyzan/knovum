import { registerSpaceRunHost } from "../../foundation/runs/resource-run-observation";
import { useSpaceArchiveSettings } from "./assets/use-space-archive-settings";
import { useSpaceStore } from "./session/space-store";

export { useSpaceArchiveSettings };

export function registerSpacesRunHost() {
  return registerSpaceRunHost(() => useSpaceStore());
}

export function commitSpacesNavigation() {
  return useSpaceStore().commitWorkspaceNavigation();
}
