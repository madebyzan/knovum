import { registerSpaceRunHost } from "../../foundation/runs/resource-run-observation";
import { useSpaceStore } from "./session/space-store";
import { useSpaceArchiveSettings } from "./workspace/use-space-archive-settings";

export { useSpaceArchiveSettings };

export function registerSpacesRunHost() {
  return registerSpaceRunHost(() => useSpaceStore());
}

export function commitSpacesNavigation() {
  return useSpaceStore().commitWorkspaceNavigation();
}
