import { registerSpaceRunHost } from "../../foundation/runs/resource-run-observation";
import { useSpaceStore } from "./session/space-store";

export function registerSpacesRunHost() {
  return registerSpaceRunHost(() => useSpaceStore());
}

export function commitSpacesNavigation() {
  return useSpaceStore().commitWorkspaceNavigation();
}
