import { runEditingCommand } from "../../foundation/commands/editing-responder";
import { EDITING_COMMANDS } from "../../foundation/commands/text-editing";
import type { AppCommand } from "../../shared/contracts/app-command";
import type { EditingCommand } from "../../shared/contracts/generated/core/EditingCommand";
import type { WorkspaceDefinition } from "../../shared/contracts/workspace-definition";

interface ShellCommandActions {
  openCommandPalette: () => void;
  openSettings: () => void;
  checkForUpdates?: () => void;
  openShortcuts?: () => void;
  toggleSidebar: () => void;
  toggleRightSidebar: () => void;
}

interface ShellCommandLabels {
  editingLabelByCommand: Record<EditingCommand, string>;
  settings: string;
  checkForUpdates?: string;
  commandPalette: string;
  shortcuts?: string;
  toggleSidebar: string;
  toggleRightSidebar: string;
}

interface ShellCommandContext {
  workspaceActive: boolean;
  actions: ShellCommandActions;
  labels: ShellCommandLabels;
  workspaceCommands: readonly AppCommand[];
}

export function createShellCommands(
  workspace: WorkspaceDefinition,
  context: ShellCommandContext,
): readonly AppCommand[] {
  const { workspaceActive, actions, labels, workspaceCommands } = context;
  const viewCommands: AppCommand[] = [];
  if (workspaceActive) {
    viewCommands.push({
      id: "view.toggle-sidebar",
      title: labels.toggleSidebar,
      shortcut: "$mod+B",
      category: "navigation",
      run: actions.toggleSidebar,
    });
    if (workspace.rightSidebarAvailable.value) {
      viewCommands.push({
        id: "view.toggle-right-sidebar",
        title: labels.toggleRightSidebar,
        shortcut: "$mod+Shift+B",
        allowInEditable: true,
        category: "navigation",
        run: actions.toggleRightSidebar,
      });
    }
  }

  const baseCommands: AppCommand[] = [
    // The macOS Application Menu delivers these intents; elsewhere the keyboard reaches the same
    // responder chain directly, so they carry no keyboard binding of their own.
    ...EDITING_COMMANDS.map<AppCommand>((intent) => ({
      id: `editing.${intent}`,
      title: labels.editingLabelByCommand[intent],
      category: "editing",
      palette: false,
      run: () => runEditingCommand(intent),
    })),
    {
      id: "shell.command-palette",
      title: labels.commandPalette,
      shortcut: "$mod+K",
      appMenuShortcut: true,
      allowInEditable: true,
      category: "general",
      run: actions.openCommandPalette,
    },
    {
      id: "navigate.settings",
      title: labels.settings,
      shortcut: "$mod+,",
      appMenuShortcut: true,
      category: "general",
      run: actions.openSettings,
    },
  ];

  if (actions.checkForUpdates && labels.checkForUpdates) {
    baseCommands.push({
      id: "application.check-for-updates",
      title: labels.checkForUpdates,
      category: "general",
      run: actions.checkForUpdates,
    });
  }

  if (actions.openShortcuts && labels.shortcuts) {
    baseCommands.push({
      id: "shell.shortcuts",
      title: labels.shortcuts,
      shortcut: "$mod+/",
      category: "general",
      run: actions.openShortcuts,
    });
  }

  return [...baseCommands, ...(workspaceActive ? workspaceCommands : []), ...viewCommands];
}
