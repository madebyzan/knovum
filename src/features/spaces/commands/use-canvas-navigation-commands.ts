import { computed } from "vue";
import { useI18n } from "vue-i18n";

import { availableWhen } from "../../../shared/contracts/action-availability";
import type { AppCommand, CommandCategory } from "../../../shared/contracts/app-command";
import type { StrictOmit } from "../../../shared/contracts/strict-omit";
import type { WorkspaceRightSidebarController } from "../../../shared/contracts/workspace-right-sidebar";
import { CANVAS_REFERENCE_ZOOM } from "../canvas/core/canvas-zoom";
import { currentSelectionRoots } from "../canvas/core/selection-roots";
import { useCanvasToolStore } from "../canvas/host/canvas-tool-store";
import { createContextDock } from "../canvas/host/use-context-dock";
import { isSpaceSemanticNode } from "../model/knowledge/semantic-node";
import { resolveSelectionFocusTarget } from "../model/scenes/focus-target";
import { SPACE_COMMAND_KEYBINDINGS, SPACE_COMMAND_SHORTCUTS } from "../model/space-command-shortcuts";
import { ancestorsOf, createStructureIndex } from "../model/structure/structure-index";
import { useSceneNavigation } from "../scenes/use-scene-navigation";
import { getCanvasEditorSession } from "../session/canvas/editor-session";
import { useSpaceStore } from "../session/space-store";
import { CANVAS_TOOL_COMMANDS } from "./canvas-tool-commands";

export function useCanvasNavigationCommands(rightSidebar: WorkspaceRightSidebarController) {
  const { t } = useI18n();
  const store = useSpaceStore();
  const dock = createContextDock(rightSidebar);
  const session = getCanvasEditorSession();
  const tools = useCanvasToolStore();
  const scenes = useSceneNavigation();
  const selectedNodes = () => {
    const selected = new Set(session.selection.value.nodeIds);
    return store.nodes.filter(({ id }) => selected.has(id));
  };
  const selectedStructureNodeIds = () =>
    currentSelectionRoots(
      session.selection.value.nodeIds,
      session.selection.value.structureNodeIds,
      createStructureIndex(store.editSnapshot.structure),
    ).map(({ id }) => id);
  const hasSelection = () => {
    const { nodeIds, structureNodeIds, relationIds } = session.selection.value;
    return Boolean(nodeIds.length || structureNodeIds.length || relationIds.length);
  };
  const dismissReaderOverlay = (): boolean => {
    if (store.referenceTarget) {
      store.closeReferencePanel();
      return true;
    }
    if (store.readingTarget && store.readerFocusMode) {
      store.toggleReaderFocusMode();
      return true;
    }
    return false;
  };
  const cancelCanvasOrReaderInteraction = () => {
    if (tools.tool !== "select") {
      tools.resetTool();
      return;
    }
    if (session.directManipulation.value) {
      session.activeEditor.value?.cancelInteraction();
      return;
    }
    if (dismissReaderOverlay()) return;
    if (store.canvasFocusIds.length > 0) {
      store.clearCanvasFocus();
      return;
    }
    if (!hasSelection() && store.readingTarget) store.closeSourceReader();
    else session.activeEditor.value?.cancelInteraction();
  };
  return computed<readonly AppCommand[]>(() => [
    ...CANVAS_TOOL_COMMANDS.map((toolCommand) =>
      command(`spaces.tool-${toolCommand.tool}`, t(toolCommand.title), {
        shortcut: toolCommand.shortcut,
        availability: () =>
          availableWhen(
            toolCommand.tool !== "pan" || store.editSnapshot.structure.length > 0,
            "selection_not_eligible",
          ),
        run: () => tools.selectTool(toolCommand.tool),
      }),
    ),
    command("spaces.cancel-canvas-interaction", t("spaces.canvas.cancelInteraction"), {
      shortcut: SPACE_COMMAND_SHORTCUTS.cancelInteraction,
      run: cancelCanvasOrReaderInteraction,
    }),
    command("spaces.zoom-in", t("spaces.canvas.zoom.in"), {
      shortcut: SPACE_COMMAND_SHORTCUTS.zoomIn,
      keybindings: SPACE_COMMAND_KEYBINDINGS.zoomIn,
      availability: () => availableWhen(store.editSnapshot.structure.length > 0, "selection_not_eligible"),
      run: () => session.activeEditor.value?.zoomIn(),
    }),
    command("spaces.zoom-out", t("spaces.canvas.zoom.out"), {
      shortcut: SPACE_COMMAND_SHORTCUTS.zoomOut,
      availability: () => availableWhen(store.editSnapshot.structure.length > 0, "selection_not_eligible"),
      run: () => session.activeEditor.value?.zoomOut(),
    }),
    command("spaces.zoom-reset", t("spaces.canvas.shortcuts.zoomReset"), {
      shortcut: SPACE_COMMAND_SHORTCUTS.resetZoom,
      availability: () => availableWhen(store.editSnapshot.structure.length > 0, "selection_not_eligible"),
      run: () => session.activeEditor.value?.setZoom(CANVAS_REFERENCE_ZOOM),
    }),
    command("spaces.zoom-to-fit", t("spaces.canvas.zoom.toFitContent"), {
      shortcut: SPACE_COMMAND_SHORTCUTS.zoomToFit,
      keybindings: SPACE_COMMAND_KEYBINDINGS.zoomToFit,
      availability: () => availableWhen(store.editSnapshot.structure.length > 0, "selection_not_eligible"),
      run: () => session.activeEditor.value?.zoomToFit(),
    }),
    command("spaces.zoom-to-selection", t("spaces.canvas.zoom.toSelection"), {
      shortcut: SPACE_COMMAND_SHORTCUTS.zoomToSelection,
      keybindings: SPACE_COMMAND_KEYBINDINGS.zoomToSelection,
      availability: () => availableWhen(hasSelection(), "no_selection"),
      run: () => session.activeEditor.value?.zoomToSelection(),
    }),
    command("spaces.toggle-minimap", t("spaces.canvas.minimap.toggle"), {
      shortcut: SPACE_COMMAND_SHORTCUTS.toggleMinimap,
      availability: () => availableWhen(store.editSnapshot.structure.length > 0, "selection_not_eligible"),
      run: () => {
        store.minimapOpen = !store.minimapOpen;
      },
    }),
    command("spaces.toggle-reader", t("spaces.inspector.reader.read"), {
      shortcut: SPACE_COMMAND_SHORTCUTS.toggleReader,
      availability: () =>
        availableWhen(selectedNodes().length === 1 || Boolean(store.readingTarget), "no_selection"),
      run: () => {
        const node = selectedNodes()[0];
        if (!node || (selectedNodes().length === 1 && store.readingTarget?.nodeId === node.id)) {
          store.closeSourceReader();
          return;
        }
        store.openSourceReader({ nodeId: node.id });
      },
    }),
    command(
      "spaces.toggle-reader-focus-mode",
      t(
        store.readerFocusMode ? "spaces.inspector.reader.exitFocusMode" : "spaces.inspector.reader.focusMode",
      ),
      {
        availability: () => availableWhen(Boolean(store.readingTarget), "no_selection"),
        run: () => store.toggleReaderFocusMode(),
      },
    ),
    command("spaces.previous-scene", t("spaces.scenes.previous"), {
      shortcut: SPACE_COMMAND_SHORTCUTS.previousScene,
      category: "navigation",
      availability: () => availableWhen(scenes.scenes.value.length > 1, "not_enough_scenes"),
      run: () => scenes.stepScene(-1),
    }),
    command("spaces.next-scene", t("spaces.scenes.next"), {
      shortcut: SPACE_COMMAND_SHORTCUTS.nextScene,
      category: "navigation",
      availability: () => availableWhen(scenes.scenes.value.length > 1, "not_enough_scenes"),
      run: () => scenes.stepScene(1),
    }),
    command("spaces.ask", t("spaces.conversation.evidence.ask"), {
      shortcut: SPACE_COMMAND_SHORTCUTS.ask,
      run: () => dock.openAsk("space", { restart: true }),
    }),
    command("spaces.focus-selection", t("spaces.scenes.focus.selection"), {
      availability: () => {
        const nodes = selectedNodes();
        if (nodes.length === 0) return availableWhen(false, "no_selection");
        return availableWhen(
          Boolean(
            resolveSelectionFocusTarget({
              contentIds: nodes.map(({ id }) => id),
              relations: store.relations,
            }),
          ),
          "selection_not_eligible",
        );
      },
      run: () => {
        const target = resolveSelectionFocusTarget({
          contentIds: selectedNodes().map(({ id }) => id),
          relations: store.relations,
        });
        if (!target) return;
        store.activeSceneId = undefined;
        store.canvasFocusIds = target.nodeIds;
      },
    }),
    command("spaces.connect-selection", t("spaces.canvas.relations.connect"), {
      availability: () =>
        availableWhen(
          selectedNodes().length === 2 && selectedNodes().filter(isSpaceSemanticNode).length === 2,
          "selection_not_eligible",
        ),
      run: async () => {
        const [source, target] = selectedNodes().filter(isSpaceSemanticNode);
        if (source && target) await store.createRelation(source.id, target.id, "related");
      },
    }),
    command("spaces.toggle-selection-lock", t("spaces.canvas.selection.toggleLock"), {
      shortcut: SPACE_COMMAND_SHORTCUTS.lockSelection,
      category: "editing",
      availability: () => {
        const index = createStructureIndex(store.editSnapshot.structure);
        const structureNodeIds = selectedStructureNodeIds();
        return availableWhen(
          structureNodeIds.length > 0 &&
            structureNodeIds.every((id) => !ancestorsOf(id, index).some(({ locked }) => locked)),
          "selection_not_eligible",
        );
      },
      run: async () => {
        const index = createStructureIndex(store.editSnapshot.structure);
        const rootIds = selectedStructureNodeIds();
        const locked = !rootIds.every((id) => index.structureById.get(id)?.locked);
        await store.executeSpaceEdit({ kind: "structure.set-lock", rootIds, locked });
      },
    }),
  ]);
}

function command(
  commandId: string,
  title: string,
  input: StrictOmit<AppCommand, "id" | "title" | "category"> & { category?: CommandCategory },
): AppCommand {
  const { category = "canvas", ...commandInput } = input;
  return { id: commandId, title, category, ...commandInput };
}
