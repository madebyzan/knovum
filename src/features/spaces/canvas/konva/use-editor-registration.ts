import type Konva from "konva";
import { nextTick, onMounted, toValue, watch, type MaybeRefOrGetter, type Ref } from "vue";
import type { VueKonvaRef } from "vue-konva/core";

import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import type { SpaceRelation } from "../../model/relations/relation";
import type { SpaceEditSnapshot } from "../../model/structure/schema/edit-snapshot";
import type { CanvasHostEvents } from "../core/contracts/canvas-editor";
import type { CanvasPoint, CanvasRect } from "../core/contracts/canvas-editor-port";
import type { CanvasNodeLayoutV1 } from "../core/schema/document";
import type { CanvasPalette } from "../host/use-canvas-palette";
import type { CanvasFrameMutation } from "./canvas-editor-port-options";
import { createKonvaEditorPort } from "./create-canvas-editor-port";
import type { CanvasDocumentModel } from "./document/canvas-document-model";
import type { CanvasScene } from "./scene/canvas-scene";
import type { useCanvasSelection } from "./selection/use-canvas-selection";
import type { useStageViewport } from "./viewport/use-stage-viewport";

interface EditorRegistrationOptions {
  cancelInteraction(): void;
  suspendInteraction(): void;
  events: CanvasHostEvents;
  focusNodeIds(): readonly string[];
  host: MaybeRefOrGetter<HTMLElement | null>;
  layouts: MaybeRefOrGetter<readonly CanvasNodeLayoutV1[]>;
  lockedNodeIds(): ReadonlySet<string>;
  model: CanvasDocumentModel;
  nodeById(nodeId: string): SpaceCanvasNode | undefined;
  runFrameMutation(mutation: CanvasFrameMutation): Promise<void>;
  nudgeSelection(offset: CanvasPoint): Promise<void>;
  nodes(): readonly SpaceCanvasNode[];
  palette(): CanvasPalette;
  relations(): readonly SpaceRelation[];
  relationBoundsById(): ReadonlyMap<string, CanvasRect>;
  pastePoint(): CanvasPoint;
  selectableNodeIds(): readonly string[];
  scene(): CanvasScene;
  snapshot(): SpaceEditSnapshot;
  structureBoundsById(): ReadonlyMap<string, CanvasRect>;
  selection: ReturnType<typeof useCanvasSelection>;
  stage: Ref<Konva.Stage | undefined>;
  stageComponent: MaybeRefOrGetter<VueKonvaRef<Konva.Stage> | null>;
  viewport: ReturnType<typeof useStageViewport>;
}

export function useEditorRegistration(options: EditorRegistrationOptions) {
  let editor: ReturnType<typeof createKonvaEditorPort> | undefined;
  watch(options.focusNodeIds, (ids) => editor?.reveal(ids, "focus"));
  onMounted(async () => {
    await nextTick();
    options.stage.value = toValue(options.stageComponent)?.getStage();
    if (!toValue(options.host)) throw new Error("Konva canvas host is not mounted");
    editor = createKonvaEditorPort({
      ...options.events,
      cancelInteraction: options.cancelInteraction,
      suspendInteraction: options.suspendInteraction,
      runFrameMutation: options.runFrameMutation,
      host: () => toValue(options.host)!,
      layouts: () => toValue(options.layouts),
      lockedNodeIds: options.lockedNodeIds,
      model: options.model,
      nodeById: options.nodeById,
      nudgeSelection: options.nudgeSelection,
      nodes: options.nodes,
      palette: options.palette,
      pastePoint: options.pastePoint,
      relationIds: () => options.selection.relationIds.value,
      relationBoundsById: options.relationBoundsById,
      relations: options.relations,
      scene: options.scene,
      selectableNodeIds: options.selectableNodeIds,
      selectedNodeIds: () => options.selection.nodeIds.value,
      selectedStructureNodeIds: () => options.selection.structureNodeIds.value,
      setSelection: options.selection.setNodeIds,
      setStructureSelection: options.selection.setStructureNodeIds,
      snapshot: options.snapshot,
      structureBoundsById: options.structureBoundsById,
      animateViewport: options.viewport.animateViewport,
      beginViewportGesture: options.viewport.beginViewportGesture,
      panViewport: options.viewport.panViewport,
      setViewport: options.viewport.setViewport,
      size: () => options.viewport.size,
      viewport: options.viewport.getViewport,
    });
    options.events.onReady(editor);
    editor.reveal(options.focusNodeIds(), "focus");
  });
}
