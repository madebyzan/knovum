import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { nextCanvasBackgroundPattern } from "../../../foundation/preferences/canvas-options";
import { usePreferencesStore } from "../../../foundation/preferences/preferences-store";
import type { AppCommand } from "../../../shared/contracts/app-command";
import type { WorkspaceCommandContext } from "../../../shared/contracts/workspace-definition";
import { systemPreviewLabelKey } from "../assets/asset-preview";
import { activeCanvasExchangePort as activeExchange } from "../canvas-exchange/canvas-exchange-session";
import { currentSelectionRoots } from "../canvas/core/selection-roots";
import { useNodeOperationGate } from "../canvas/host/use-node-operation-gate";
import { documentEditCommands } from "../document-editing/document-edit-commands";
import { isSpaceSemanticNode } from "../model/knowledge/semantic-node";
import { createStructureIndex } from "../model/structure/structure-index";
import { useGlobalFindCommand } from "../search/use-global-find-command";
import { getCanvasEditorSession } from "../session/canvas/editor-session";
import { useSpaceStore } from "../session/space-store";
import { videoEditCommands } from "../video-editing/video-edit-commands";
import { branchCanvasNode } from "../workbench/canvas-tree-actions";
import { createCanvasEditingCommands } from "./canvas-editing-commands";
import { createCanvasExchangeCommands } from "./canvas-exchange-commands";
import {
  guardAllCommands,
  guardCanvasExchangeCommands,
  guardNavigationCommands,
  guardSelectionCommands,
} from "./node-operation-command-policy";
import { NUDGE_COMMANDS } from "./nudge-commands";
import { spacePreviewCommand } from "./space-preview-command";
import { useCanvasNavigationCommands } from "./use-canvas-navigation-commands";
import { useSpaceLibraryCommands } from "./use-space-library-commands";
import { useSpaceStructureCommands } from "./use-space-structure-commands";
import { useWorkbenchTabCommands } from "./use-workbench-tab-commands";

export function useSpaceCommands({ sidebar, rightSidebar }: WorkspaceCommandContext) {
  const { t } = useI18n();
  const store = useSpaceStore();
  const preferences = usePreferencesStore();
  const { activeEditor, selection, transitioning } = getCanvasEditorSession();
  const nodeOperations = useNodeOperationGate();
  const workbenchTabCommands = useWorkbenchTabCommands();
  const globalFindCommand = useGlobalFindCommand();
  const libraryCommands = useSpaceLibraryCommands();
  const canvasNavigationCommands = useCanvasNavigationCommands(rightSidebar);
  const selectedIds = () => selection.value.nodeIds;
  const selectedStructureNodeIds = () => {
    const index = createStructureIndex(store.editSnapshot.structure);
    return currentSelectionRoots(selectedIds(), selection.value.structureNodeIds, index).map(({ id }) => id);
  };
  const structureCommands = useSpaceStructureCommands({ selectedStructureNodeIds, sidebar });
  return computed<readonly AppCommand[]>(() => {
    const workbenchCommands = [...workbenchTabCommands.value, ...globalFindCommand.value];
    if (transitioning.value) return workbenchCommands;
    if (store.surface.kind === "library") return [...workbenchCommands, ...libraryCommands.value];
    if (!store.activeSpaceId) return workbenchCommands;
    if (store.surface.kind === "video") return [...workbenchCommands, ...videoEditCommands()];
    if (store.surface.kind === "document") return [...workbenchCommands, ...documentEditCommands()];

    const hasStructureSelection = selectedStructureNodeIds().length > 0;
    const editingCommands: AppCommand[] = [
      ...structureCommands.value,
      {
        id: "spaces.focus-outline",
        title: t("spaces.sidebar.outline.title"),
        shortcut: "$mod+Shift+O",
        category: "canvas",
        run: () => {
          store.outlineFocusRequest += 1;
        },
      },
      {
        id: "spaces.find",
        title: t("spaces.search.find.title"),
        shortcut: "$mod+F",
        category: "canvas",
        run: () => {
          store.findOpen = true;
        },
      },
      ...createCanvasEditingCommands({
        canRedo: () => store.canRedo,
        canUndo: () => store.canUndo,
        editor: () => activeEditor.value,
        hasNodeSelection: () => selectedStructureNodeIds().length > 0,
        hasSelection: () => selectedStructureNodeIds().length > 0 || selection.value.relationIds.length > 0,
        labels: {
          copy: t("common.copy"),
          cut: t("common.cut"),
          deleteSelection: t("spaces.canvas.selection.delete"),
          duplicate: t("common.duplicate"),
          paste: t("common.paste"),
          redo: t("common.redo"),
          selectAll: t("common.selectAll"),
          undo: t("common.undo"),
        },
        redo: () => store.redo(),
        undo: () => store.undo(),
      }),
    ];
    const exchangeCommands = createCanvasExchangeCommands({
      exchange: () => activeExchange.value,
      spaceTitle: () => store.activeSpace?.title,
      importTitle: t("spaces.importExport.jsonCanvas.import"),
      exportTitle: t("spaces.importExport.jsonCanvas.export"),
    });
    const nudgeCommands = hasStructureSelection
      ? NUDGE_COMMANDS.map<AppCommand>((input) => ({
          id: input.id,
          title: t(input.titleKey),
          shortcut: input.shortcut,
          shortcutListing: {
            groupId: input.shortcut.includes("Shift") ? "canvas.nudge-large" : "canvas.nudge",
            title: t(
              input.shortcut.includes("Shift")
                ? "spaces.canvas.shortcuts.nudgeLarge"
                : "spaces.canvas.shortcuts.nudgeSelection",
            ),
            shortcut: input.shortcut.includes("Shift") ? "Shift+Arrow keys" : "Arrow keys",
          },
          category: "canvas",
          run: () => activeEditor.value?.nudgeSelection({ x: input.x, y: input.y }),
        }))
      : [];
    const preview = spacePreviewCommand(store.nodes, selectedIds(), t(systemPreviewLabelKey()));
    const canvasBackgroundCommand: AppCommand = {
      id: "spaces.cycle-canvas-background-pattern",
      title: t("spaces.canvas.background.cyclePattern"),
      category: "canvas",
      run: () =>
        store.setBackgroundPattern(
          nextCanvasBackgroundPattern(store.backgroundPattern ?? preferences.canvas.backgroundPattern),
        ),
    };
    const knowledgeHealthCommand: AppCommand = {
      id: "spaces.knowledge-health",
      title: t("spaces.knowledge.health.title"),
      category: "canvas",
      run: () => store.openKnowledgeHealth(),
    };
    const singleSemanticNode =
      selectedIds().length === 1
        ? store.nodes.find((node) => node.id === selectedIds()[0] && isSpaceSemanticNode(node))
        : undefined;
    const treeBranchCommands: AppCommand[] = singleSemanticNode
      ? [
          {
            id: "spaces.branch-child",
            title: t("spaces.treeProjection.canvas.addChildBranch"),
            shortcut: "Tab",
            category: "canvas",
            run: async () => {
              const created = await branchCanvasNode(store, singleSemanticNode, {
                mode: "child",
                defaultTitle: t("spaces.treeProjection.canvas.newBranchTitle"),
              });
              if (created) getCanvasEditorSession().selectNodes([created.id]);
            },
          },
          {
            id: "spaces.branch-sibling",
            title: t("spaces.treeProjection.canvas.addSiblingBranch"),
            shortcut: "Shift+Enter",
            category: "canvas",
            run: async () => {
              const created = await branchCanvasNode(store, singleSemanticNode, {
                mode: "sibling",
                defaultTitle: t("spaces.treeProjection.canvas.newBranchTitle"),
              });
              if (created) getCanvasEditorSession().selectNodes([created.id]);
            },
          },
        ]
      : [];
    return [
      ...workbenchCommands,
      ...guardSelectionCommands(editingCommands, nodeOperations.allows),
      ...guardCanvasExchangeCommands(exchangeCommands, nodeOperations.allows),
      ...guardAllCommands(nudgeCommands, "structure", nodeOperations.allows),
      ...guardAllCommands(treeBranchCommands, "structure", nodeOperations.allows),
      ...guardNavigationCommands(canvasNavigationCommands.value, nodeOperations.allows),
      canvasBackgroundCommand,
      knowledgeHealthCommand,
      ...(preview ? [preview] : []),
    ];
  });
}
