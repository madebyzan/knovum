import { readonly, shallowRef } from "vue";

import type { SpatialTetherAnchor } from "../model/reading/reader-spatial-tether";

const activeAnchor = shallowRef<SpatialTetherAnchor>();

/** Reactive read-only handle to the currently hovered reader-to-canvas spatial tether. */
export const activeSpatialTether = readonly(activeAnchor);

export function activateSpatialTether(anchor: SpatialTetherAnchor): void {
  activeAnchor.value = anchor;
}

export function clearSpatialTether(targetNodeId?: string): void {
  if (!activeAnchor.value) return;
  if (targetNodeId !== undefined && activeAnchor.value.targetNodeId !== targetNodeId) return;
  activeAnchor.value = undefined;
}
