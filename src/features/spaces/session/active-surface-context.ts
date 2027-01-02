import { shallowRef } from "vue";

import type { SpaceSurface } from "./space-surface";

/**
 * Unidirectional declaration of what the user is actively focusing on in the main stage.
 * Auxiliary right-sidebar panels (such as Conversation) subscribe to this context without
 * coupling to individual stage implementations; independent panels (such as Browser) ignore it.
 */
export type ActiveSurfaceContext =
  | { readonly kind: "canvas"; readonly spaceId: string; readonly nodeIds: readonly string[] }
  | { readonly kind: "document"; readonly spaceId: string; readonly nodeId: string }
  | { readonly kind: "publish"; readonly spaceId: string; readonly nodeIds: readonly string[] }
  | { readonly kind: "none" };

/**
 * Write-back sink registered by an active document editor so auxiliary panels (e.g. Conversation)
 * can insert generated Markdown directly into the live editor without cross-feature L3 coupling.
 */
export interface ActiveDocumentInsertTarget {
  readonly nodeId: string;
  readonly getTitle: () => string;
  readonly insertMarkdown: (markdown: string) => boolean;
}

const activeDocumentInsertTarget = shallowRef<ActiveDocumentInsertTarget>();

export function registerActiveDocumentInsertTarget(target: ActiveDocumentInsertTarget): () => void {
  activeDocumentInsertTarget.value = target;
  return () => {
    if (activeDocumentInsertTarget.value === target) activeDocumentInsertTarget.value = undefined;
  };
}

export function getActiveDocumentInsertTarget(nodeId: string): ActiveDocumentInsertTarget | undefined {
  const current = activeDocumentInsertTarget.value;
  return current?.nodeId === nodeId ? current : undefined;
}

export function resolveActiveSurfaceContext(
  surface: SpaceSurface,
  spaceId: string | undefined,
  canvasSelectedNodeIds: readonly string[],
): ActiveSurfaceContext {
  if (!spaceId) return { kind: "none" };
  switch (surface.kind) {
    case "document":
      return { kind: "document", spaceId, nodeId: surface.nodeId };
    case "publish":
      return { kind: "publish", spaceId, nodeIds: surface.nodeIds };
    case "canvas":
      return { kind: "canvas", spaceId, nodeIds: canvasSelectedNodeIds };
    case "library":
    case "publishing":
    case "uninitialized":
      return { kind: "none" };
  }
}

export function activeSurfaceContextNodeIds(context: ActiveSurfaceContext): readonly string[] {
  switch (context.kind) {
    case "document":
      return [context.nodeId];
    case "publish":
    case "canvas":
      return context.nodeIds;
    case "none":
      return [];
  }
}
