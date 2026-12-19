import { isMac } from "../../../foundation/desktop/host-platform";
import { logDesktopInfo } from "../../../foundation/desktop/logger";
import { availableWhen } from "../../../shared/contracts/action-availability";
import type { AppCommand } from "../../../shared/contracts/app-command";
import type { CanvasEditorPort } from "../canvas/core/contracts/canvas-editor-port";
import { runEditorMutation } from "../session/editor-protection-feedback";

interface CanvasEditingCommandLabels {
  copy: string;
  cut: string;
  deleteSelection: string;
  duplicate: string;
  paste: string;
  redo: string;
  selectAll: string;
  undo: string;
}

interface CanvasEditingCommandOptions {
  canRedo: () => boolean;
  canUndo: () => boolean;
  editor: () =>
    | Pick<
        CanvasEditorPort,
        | "copySelection"
        | "cutSelection"
        | "deleteSelection"
        | "duplicateSelection"
        | "pasteSelection"
        | "selectAll"
      >
    | undefined;
  hasNodeSelection: () => boolean;
  hasSelection: () => boolean;
  labels: CanvasEditingCommandLabels;
  redo: () => Promise<void>;
  undo: () => Promise<void>;
}

export function createCanvasEditingCommands(options: CanvasEditingCommandOptions): AppCommand[] {
  const editor = options.editor;
  return [
    {
      id: "spaces.undo",
      title: options.labels.undo,
      shortcut: "$mod+Z",
      editingIntent: "undo",
      category: "editing",
      availability: () => availableWhen(options.canUndo(), "nothing_to_undo"),
      run: () => runEditorMutation(options.undo),
    },
    {
      id: "spaces.redo",
      title: options.labels.redo,
      shortcut: "$mod+Shift+Z",
      editingIntent: "redo",
      category: "editing",
      availability: () => availableWhen(options.canRedo(), "nothing_to_redo"),
      run: () => runEditorMutation(options.redo),
    },
    {
      id: "spaces.copy",
      title: options.labels.copy,
      shortcut: "$mod+C",
      editingIntent: "copy",
      category: "editing",
      availability: () => availableWhen(options.hasNodeSelection(), "no_selection"),
      run: () => editor()?.copySelection(),
    },
    {
      id: "spaces.cut",
      title: options.labels.cut,
      shortcut: "$mod+X",
      editingIntent: "cut",
      category: "editing",
      availability: () => availableWhen(options.hasNodeSelection(), "no_selection"),
      run: () => runEditorMutation(() => editor()?.cutSelection()),
    },
    {
      id: "spaces.paste",
      title: options.labels.paste,
      shortcut: "$mod+V",
      editingIntent: "paste",
      category: "editing",
      run: async () => {
        const canvasEditor = editor();
        await logDesktopInfo(`[spaces.paste] command invoked; editor=${canvasEditor ? "active" : "missing"}`);
        if (!canvasEditor) return;
        const pasted = await canvasEditor.pasteSelection();
        await logDesktopInfo(`[spaces.paste] command completed; pasted=${pasted}`);
      },
    },
    {
      id: "spaces.duplicate",
      title: options.labels.duplicate,
      shortcut: "$mod+D",
      category: "editing",
      availability: () => availableWhen(options.hasNodeSelection(), "no_selection"),
      run: () => editor()?.duplicateSelection(),
    },
    {
      id: "spaces.delete-selection",
      title: options.labels.deleteSelection,
      shortcut: isMac() ? "Backspace" : "Delete",
      keybindings: ["Backspace", "Delete"],
      category: "editing",
      availability: () => availableWhen(options.hasSelection(), "no_selection"),
      run: () => runEditorMutation(() => editor()?.deleteSelection()),
    },
    {
      id: "spaces.select-all",
      title: options.labels.selectAll,
      shortcut: "$mod+A",
      editingIntent: "select-all",
      category: "canvas",
      run: () => editor()?.selectAll(),
    },
  ];
}
