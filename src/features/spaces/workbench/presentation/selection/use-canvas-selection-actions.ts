import { computed, shallowRef } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../../../foundation/errors/error-format";
import type { AutoLayoutFlow } from "../../../../../shared/contracts/generated/spaces/AutoLayoutFlow";
import type {
  CanvasAlignMode,
  CanvasDistributeMode,
  CanvasLayerMove,
} from "../../../canvas/core/contracts/canvas-editor-port";
import type { CanvasNodeAppearance } from "../../../canvas/core/schema/document";
import { canvasSelectionProductState } from "../../../canvas/host/presentation/selection/selection-product-state";
import { useCanvasSelectionProjection } from "../../../canvas/host/use-canvas-selection-projection";
import { useContextDock } from "../../../canvas/host/use-context-dock";
import { useCanvasSelectionExport } from "../../../export/presentation/use-canvas-selection-export";
import { isSpaceSemanticNode } from "../../../model/knowledge/semantic-node";
import { resolveSelectionFocusTarget } from "../../../model/scenes/focus-target";
import { getCanvasEditorSession } from "../../../session/canvas/editor-session";
import { openSpaceNode } from "../../../session/canvas/selection-actions";
import { useSpaceStore } from "../../../session/space-store";
import { branchCanvasNode, weaveCanvasTreeToMarkdown } from "../../canvas-tree-actions";
import { useCanvasEditorProtection } from "../use-canvas-editor-protection";
import { useCanvasOperationRunner } from "../use-canvas-operation-runner";
import { createCanvasStructureSelectionActions } from "./canvas-structure-selection-actions";
import { useCanvasReparentActions } from "./use-canvas-reparent-actions";
import { useCanvasSelectedMedia } from "./use-canvas-selected-media";

export function useCanvasSelectionActions() {
  const { t } = useI18n();
  const store = useSpaceStore();
  const lineageNodeId = shallowRef<string | undefined>(undefined);
  const lineageOpen = shallowRef(false);
  const dock = useContextDock();
  const editorSession = getCanvasEditorSession();
  const { allows, run: runNodeOperation } = useCanvasOperationRunner();
  const runSelectionMutation = (operation: () => Promise<unknown>) =>
    runNodeOperation("structure", operation);
  const { selection, selectedNodes } = useCanvasSelectionProjection(() => store.nodes);
  const state = computed(() =>
    canvasSelectionProductState({
      nodes: store.nodes,
      selectedIds: selection.value.nodeIds,
      selectedStructureNodeIds: selection.value.structureNodeIds,
      snapshot: store.editSnapshot,
    }),
  );
  const editorProtection = useCanvasEditorProtection(selection, () => state.value.structureNodeIds);
  const selectionExport = useCanvasSelectionExport(state, selectedNodes);
  const visible = computed(
    () =>
      Boolean(selection.value.nodeIds.length) ||
      Boolean(selection.value.structureNodeIds.length) ||
      Boolean(selection.value.relationIds.length),
  );
  const selectedAppearance = computed(() => selection.value.singleNodeAppearance);
  const { selectedImageNode, selectedVideoNode } = useCanvasSelectedMedia(selectedNodes);
  const reparentActions = useCanvasReparentActions({
    state,
    run: runSelectionMutation,
  });
  const structureActions = createCanvasStructureSelectionActions({
    state,
    run: runSelectionMutation,
  });

  function setAppearance(patch: Partial<CanvasNodeAppearance>) {
    if (!allows("edit")) return;
    const nodeId = selection.value.nodeIds.length === 1 ? selection.value.nodeIds[0] : undefined;
    if (!nodeId) return;
    editorSession.activeEditor.value?.setNodeAppearance(nodeId, patch);
  }

  function editVideo() {
    if (!allows("edit")) return;
    const node = selectedVideoNode.value;
    if (node) runNodeOperation("edit", () => store.openVideoEditor(node.id));
  }

  function open() {
    const node = selectedNodes.value[0];
    const effect = node?.data.kind === "note" || node?.data.kind === "markdown" ? "edit" : "inspect";
    runNodeOperation(effect, () => openSpaceNode(node));
  }

  function inspect() {
    const node = selectedNodes.value[0];
    if (node) dock.openNodeInfo(node.id);
  }

  function ask() {
    dock.openAsk(state.value.askScope, {
      restart: true,
      nodeIds: state.value.content.map(({ id }) => id),
    });
  }

  function connect() {
    const [source, target] = state.value.content.filter(isSpaceSemanticNode);
    if (source && target)
      runNodeOperation("structure", () => store.createRelation(source.id, target.id, "related"));
  }

  const focusTarget = computed(() =>
    resolveSelectionFocusTarget({
      contentIds: state.value.content.map(({ id }) => id),
      relations: store.relations,
      isSection: Boolean(state.value.section),
    }),
  );
  const focusIntent = computed(() => focusTarget.value?.mode);

  function focus() {
    const target = focusTarget.value;
    if (!target) return;
    store.activeSceneId = undefined;
    store.canvasFocusIds = target.nodeIds;
    requestAnimationFrame(() => editorSession.activeEditor.value?.focus());
  }

  function duplicate() {
    const editor = editorSession.activeEditor.value;
    if (editor) runNodeOperation("clone", () => editor.duplicateSelection());
  }

  function align(mode: CanvasAlignMode) {
    const editor = editorSession.activeEditor.value;
    if (editor) runSelectionMutation(() => editor.alignSelection(mode));
  }

  function distribute(mode: CanvasDistributeMode) {
    const editor = editorSession.activeEditor.value;
    if (editor) runSelectionMutation(() => editor.distributeSelection(mode));
  }

  function autoLayout(flow: AutoLayoutFlow) {
    const editor = editorSession.activeEditor.value;
    if (editor) runSelectionMutation(() => editor.autoLayoutSelection(flow));
  }

  function moveLayer(mode: CanvasLayerMove) {
    if (!allows("structure")) return;
    editorSession.activeEditor.value?.moveSelectionLayer(mode);
  }

  function toggleLock() {
    runSelectionMutation(() =>
      store.executeSpaceEdit({
        kind: "structure.set-lock",
        rootIds: state.value.structureNodeIds,
        locked: !state.value.allLocked,
      }),
    );
  }

  function moveToSpace(spaceId: string) {
    runSelectionMutation(() => store.moveStructureNodes(state.value.structureNodeIds, spaceId));
  }

  function openLineage() {
    const node = selectedNodes.value[0];
    if (!node || !isSpaceSemanticNode(node)) return;
    lineageNodeId.value = node.id;
    lineageOpen.value = true;
  }

  function focusLineageNode(nodeId: string) {
    editorSession.selectNodes([nodeId]);
    store.canvasFocusIds = [nodeId];
    requestAnimationFrame(() => editorSession.activeEditor.value?.focus());
  }

  function addBranch(mode: "child" | "sibling") {
    const node = selectedNodes.value[0];
    if (!node || !isSpaceSemanticNode(node)) return;
    runSelectionMutation(async () => {
      const created = await branchCanvasNode(store, node, {
        mode,
        defaultTitle: t("spaces.treeProjection.canvas.newBranchTitle"),
      });
      if (created) editorSession.selectNodes([created.id]);
    });
  }

  function weaveToMarkdown() {
    const node = selectedNodes.value[0];
    if (!node || !isSpaceSemanticNode(node)) return;
    runNodeOperation("edit", async () => {
      try {
        await weaveCanvasTreeToMarkdown(store, node);
        toast.success(t("spaces.treeProjection.canvas.wovenToMarkdown"));
      } catch (caught) {
        toast.error(t("spaces.treeProjection.canvas.weaveFailed"), {
          description: getErrorMessage(caught),
        });
      }
    });
  }

  function remove() {
    const editor = editorSession.activeEditor.value;
    if (editor) runSelectionMutation(() => editor.deleteSelection());
  }
  return {
    align,
    addBranch,
    autoLayout,
    ask,
    connect,
    createGroup: structureActions.createGroup,
    createSection: structureActions.createSection,
    dissolveGroup: structureActions.dissolveGroup,
    dissolveSection: structureActions.dissolveSection,
    distribute,
    exportTarget: selectionExport.target,
    exportFormat: (format: string) => runNodeOperation("export", () => selectionExport.run(format)),
    duplicate,
    focus,
    focusIntent,
    focusLineageNode,
    fitSection: structureActions.fitSection,
    inspect,
    lineageNodeId,
    lineageOpen,
    openLineage,
    weaveToMarkdown,
    editVideo,
    editorProtection,
    moveToSpace,
    moveLayer,
    open,
    parentTargets: reparentActions.targets,
    reparent: reparentActions.reparent,
    remove,
    resizeSection: structureActions.resizeSection,
    selectedNodes,
    selectedAppearance,
    selectedImageNode,
    selectedVideoNode,
    setAppearance,
    updateSectionLayout: structureActions.updateSectionLayout,
    setSectionFill: structureActions.setSectionFill,
    state,
    toggleLock,
    toggleSectionCollapsed: structureActions.toggleSectionCollapsed,
    visible,
  };
}
