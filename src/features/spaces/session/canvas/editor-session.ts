import { compact } from "es-toolkit";
import { readonly, shallowRef } from "vue";

import type {
  CanvasEditorPort,
  CanvasSelectionSnapshot,
  CanvasViewport,
} from "../../canvas/core/contracts/canvas-editor-port";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { snapshotSpaceSessionParticipants } from "../session-participants";

const activeEditor = shallowRef<CanvasEditorPort>();
const viewport = shallowRef<CanvasViewport>();
const viewportZoom = shallowRef<number>();
let liveViewport: CanvasViewport | undefined;
const viewportFrameListeners = new Set<(value: CanvasViewport) => void>();
const EMPTY_SELECTION: CanvasSelectionSnapshot = {
  nodeIds: [],
  structureNodeIds: [],
  nodePlacements: [],
  relationIds: [],
};
const selection = shallowRef<CanvasSelectionSnapshot>(EMPTY_SELECTION);
const directManipulation = shallowRef(false);
const transitioning = shallowRef(false);
const activeTextEditorNodeId = shallowRef<string>();
let transitionTail = Promise.resolve();
let pendingTransitions = 0;
let suspendedEditor: CanvasEditorPort | undefined;
let suspendedParticipants = snapshotSpaceSessionParticipants();

const editorSession = {
  activeEditor,
  activeTextEditorNodeId: readonly(activeTextEditorNodeId),
  directManipulation: readonly(directManipulation),
  transitioning: readonly(transitioning),
  selection: readonly(selection),
  viewport,
  zoom: readonly(viewportZoom),
  getLiveViewport: () => liveViewport ?? viewport.value,
  observeViewportFrames(listener: (value: CanvasViewport) => void) {
    viewportFrameListeners.add(listener);
    return () => {
      viewportFrameListeners.delete(listener);
    };
  },
  clearSelection: () => activeEditor.value?.clearSelection(),
  reveal: (nodeIds: readonly string[], mode: "ensure-visible" | "focus") =>
    activeEditor.value?.reveal(nodeIds, mode),
  selectNodes: (nodeIds: readonly string[]) => activeEditor.value?.selectNodes(nodeIds),
  selectStructureNodes: (structureNodeIds: readonly string[]) =>
    activeEditor.value?.selectStructureNodes(structureNodeIds),
};

export function getCanvasEditorSession() {
  return editorSession;
}

export function currentCanvasEditor() {
  return activeEditor.value ?? suspendedEditor;
}

function notifyViewportFrame(value: CanvasViewport) {
  for (const listener of viewportFrameListeners) listener(value);
}

export function registerCanvasEditor(editor: CanvasEditorPort) {
  if (transitioning.value) suspendedEditor = editor;
  else activeEditor.value = editor;
  const initial = editor.getViewport();
  liveViewport = initial;
  viewport.value = initial;
  viewportZoom.value = initial?.zoom;
  if (initial) notifyViewportFrame(initial);
  selection.value = editor.getSelectionSnapshot();
  return () => {
    if (suspendedEditor === editor) suspendedEditor = undefined;
    if (activeEditor.value !== editor) return;
    activeEditor.value = undefined;
    liveViewport = undefined;
    viewport.value = undefined;
    viewportZoom.value = undefined;
    selection.value = EMPTY_SELECTION;
    directManipulation.value = false;
    activeTextEditorNodeId.value = undefined;
  };
}

export function updateCanvasSelectionProjection(value: CanvasSelectionSnapshot) {
  selection.value = value;
}

export function emitCanvasViewportFrame(value: CanvasViewport) {
  liveViewport = value;
  if (viewportZoom.value !== value.zoom) viewportZoom.value = value.zoom;
  notifyViewportFrame(value);
}

export function updateCanvasViewportProjection(value: CanvasViewport) {
  liveViewport = value;
  viewport.value = value;
  if (viewportZoom.value !== value.zoom) viewportZoom.value = value.zoom;
  notifyViewportFrame(value);
}

export function updateCanvasDirectManipulationProjection(mode: "active" | "idle") {
  directManipulation.value = mode === "active";
}

export function activateCanvasTextEditor(nodeId: string) {
  activeTextEditorNodeId.value = nodeId;
}

export function deactivateCanvasTextEditor(nodeId: string) {
  if (activeTextEditorNodeId.value === nodeId) activeTextEditorNodeId.value = undefined;
}

export function runCanvasSessionTransition<T>(transition: () => Promise<T>) {
  if (pendingTransitions === 0) {
    suspendedEditor = activeEditor.value;
    suspendedEditor?.suspendInteraction();
    if (activeEditor.value === suspendedEditor) activeEditor.value = undefined;
    suspendedParticipants = snapshotSpaceSessionParticipants();
    for (const participant of suspendedParticipants) participant.suspend?.();
  }
  pendingTransitions += 1;
  transitioning.value = true;
  const operation = transitionTail.then(transition);
  transitionTail = operation.then(
    () => undefined,
    () => undefined,
  );
  return operation.finally(() => {
    pendingTransitions -= 1;
    transitioning.value = pendingTransitions > 0;
    if (pendingTransitions === 0 && !activeEditor.value) activeEditor.value = suspendedEditor;
    if (pendingTransitions === 0) {
      for (const participant of suspendedParticipants) participant.resume?.();
      suspendedParticipants = [];
      suspendedEditor = undefined;
    }
  });
}

export function selectedCanvasNodesInOrder(
  nodes: readonly SpaceCanvasNode[],
  selectedNodeIds: readonly string[],
) {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  return compact(selectedNodeIds.map((id) => nodeById.get(id)));
}
