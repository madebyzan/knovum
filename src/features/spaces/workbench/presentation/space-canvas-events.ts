import { i18n } from "../../../../foundation/i18n/instance";
import type { CanvasHostEvents } from "../../canvas/core/contracts/canvas-editor";
import type { CanvasEditorPort } from "../../canvas/core/contracts/canvas-editor-port";
import { useCanvasToolStore } from "../../canvas/host/canvas-tool-store";
import type { useNodeOperationGate } from "../../canvas/host/use-node-operation-gate";
import type { useSpaceCanvasImports } from "../../ingestion/files/presentation/use-space-canvas-imports";
import { createStructureIndex } from "../../model/structure/structure-index";
import {
  groupScopePathFor,
  reconcileGroupScopePath,
  sameGroupScopePath,
} from "../../model/structure/structure-queries";
import type { createCanvasSelectionActions } from "../../session/actions/canvas-selection-actions";
import {
  emitCanvasViewportFrame,
  updateCanvasSelectionProjection,
  updateCanvasViewportProjection,
} from "../../session/canvas/editor-session";
import { useSpaceStore } from "../../session/space-store";
import { sectionDrawCandidateIds } from "../../structure/section-draw-candidates";
import type { CanvasContentLayoutCoordinator } from "./canvas-content-layout-coordinator";

interface SpaceCanvasEventOptions {
  activateNode(nodeId: string): Promise<void>;
  attachEditor(editor: CanvasEditorPort): void;
  contentLayout: CanvasContentLayoutCoordinator;
  createTextNode: CanvasHostEvents["onCreateTextNode"];
  imports: ReturnType<typeof useSpaceCanvasImports>;
  operations: ReturnType<typeof useNodeOperationGate>;
  reportError(error: unknown): void;
  selection: ReturnType<typeof createCanvasSelectionActions>;
}

export function createSpaceCanvasEvents(options: SpaceCanvasEventOptions): CanvasHostEvents {
  const store = useSpaceStore();
  const tools = useCanvasToolStore();

  const { operations } = options;
  return {
    onCreateTextNode: (kind, point) =>
      operations.allowsGestureCommit() ? options.createTextNode(kind, point) : Promise.resolve(undefined),
    async onCreateSection(frame) {
      if (!operations.allowsGestureCommit()) return;
      await store.executeSpaceEdit({
        kind: "section.draw",
        sectionId: crypto.randomUUID(),
        title: i18n.global.t("spaces.canvas.sections.untitled"),
        frame,
        containedRootIds: sectionDrawCandidateIds(store.editSnapshot, frame),
      });
      tools.resetTool();
    },
    onExecuteSpaceEdit: (command) =>
      operations.allowsGestureCommit() ? store.executeSpaceEdit(command) : Promise.resolve(),
    onEnterGroup(structureNodeId) {
      store.groupScopePath = groupScopePathFor(
        structureNodeId,
        createStructureIndex(store.editSnapshot.structure),
      ).concat(structureNodeId);
    },
    onExitGroup() {
      if (!store.groupScopePath.length) return false;
      store.groupScopePath = store.groupScopePath.slice(0, -1);
      return true;
    },
    onClearGroupScope() {
      store.groupScopePath = [];
    },
    onCopyNodes: options.selection.copyNodes,
    onDeleteRelations: (relationIds) => {
      if (!operations.allowsGestureCommit()) return Promise.resolve();
      const wikilinkIds = new Set(
        store.relations.filter((relation) => relation.origin === "wikilink").map((relation) => relation.id),
      );
      const revocable = relationIds.filter((id) => !wikilinkIds.has(id));
      return revocable.length ? store.revokeRelations(revocable) : Promise.resolve();
    },
    onCreateRelation: async (sourceNodeId, targetNodeId) => {
      if (!operations.allowsGestureCommit()) return;
      await store.createRelation(sourceNodeId, targetNodeId, "related");
    },
    onImportFiles: options.imports.importFiles,
    onNodeActivate: options.activateNode,
    onPasteNodes: options.imports.pasteNodes,
    onError: options.reportError,
    onHistoryTransaction: store.recordHistoryMutation,
    onDirectManipulationChange: options.contentLayout.updateDirectManipulation,
    onMutationPendingChange: options.contentLayout.updateMutationPending,
    onReady: options.attachEditor,
    onSelectionChange(selection) {
      updateCanvasSelectionProjection(selection);
      if (!store.groupScopePath.length) return;
      const next = reconcileGroupScopePath(
        store.groupScopePath,
        createStructureIndex(store.editSnapshot.structure),
        selection,
      );
      if (!sameGroupScopePath(store.groupScopePath, next)) store.groupScopePath = next;
    },
    onViewportFrame: emitCanvasViewportFrame,
    onViewportReset: updateCanvasViewportProjection,
    onViewportChange: updateCanvasViewportProjection,
  };
}
