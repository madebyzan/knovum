import { computed } from "vue";

import { getCanvasEditorSession } from "../../session/canvas/editor-session";
import { useNodeOperationDraftsStore } from "../../session/node-operation-drafts-store";
import { useSpaceStore } from "../../session/space-store";

export type NodeOperationEffect = "inspect" | "edit" | "structure" | "create" | "clone" | "derive" | "export";
export type ActiveNodeOperation =
  | { kind: "image-edit"; nodeId: string }
  | { kind: "image-selection"; nodeId: string }
  | { kind: "image-removal"; nodeId: string }
  | { kind: "image-comment"; nodeId: string }
  | { kind: "text-edit"; nodeId: string }
  | { kind: "document-edit"; nodeId: string }
  | { kind: "video-edit"; nodeId: string }
  | { kind: "canvas-gesture" }
  | { kind: "node-draft"; nodeId: string };

type ActiveNodeOperationProvider = () => ActiveNodeOperation | undefined;

const operationProviders = new Map<string, ActiveNodeOperationProvider>();

export function registerActiveNodeOperationProvider(key: string, provider: ActiveNodeOperationProvider) {
  operationProviders.set(key, provider);
}

/** Projects existing feature sessions into one admission rule; it owns no second session state. */
export function useNodeOperationGate() {
  const canvas = getCanvasEditorSession();
  const space = useSpaceStore();
  const drafts = useNodeOperationDraftsStore();
  const active = computed<ActiveNodeOperation | undefined>(() => {
    for (const provider of operationProviders.values()) {
      const operation = provider();
      if (operation) return operation;
    }
    if (canvas.activeTextEditorNodeId.value)
      return { kind: "text-edit", nodeId: canvas.activeTextEditorNodeId.value };
    if (space.surface.kind === "document") return { kind: "document-edit", nodeId: space.surface.nodeId };
    if (space.surface.kind === "video") return { kind: "video-edit", nodeId: space.surface.nodeId };
    if (drafts.active) return { kind: "node-draft", nodeId: drafts.active.nodeId };
    if (canvas.directManipulation.value) return { kind: "canvas-gesture" };
    return undefined;
  });

  function allows(effect: NodeOperationEffect) {
    return space.workbench.canvas && !canvas.transitioning.value && (effect === "inspect" || !active.value);
  }

  // The canvas gesture owns its completion callback while direct manipulation is projected.
  function allowsGestureCommit() {
    return (
      space.workbench.canvas &&
      !canvas.transitioning.value &&
      (!active.value || active.value.kind === "canvas-gesture")
    );
  }

  return { active, allows, allowsGestureCommit };
}
