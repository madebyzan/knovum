import { startCurrentWindowDragging } from "../../foundation/desktop/current-window";
import { openDesktopFileDialog } from "../../foundation/desktop/dialogs";
import { invokeCommand } from "../../foundation/ipc/invoke-command";
import { listenEvent } from "../../foundation/ipc/listen-event";
import type { BlurGuardState } from "../../shared/contracts/generated/core/BlurGuardState";
import type { EditingCommand } from "../../shared/contracts/generated/core/EditingCommand";
import type { QuickCaptureHideFocus } from "../../shared/contracts/generated/core/QuickCaptureHideFocus";
import type { QuickCaptureOpenedPayload } from "../../shared/contracts/generated/core/QuickCaptureOpenedPayload";
import { tauriEvents } from "../../shared/contracts/generated/core/tauri-events";
import type { CaptureOutcome } from "../../shared/contracts/generated/spaces/CaptureOutcome";
import type { CaptureRequest } from "../../shared/contracts/generated/spaces/CaptureRequest";
import type { KnowledgeMatchRequest } from "../../shared/contracts/generated/spaces/KnowledgeMatchRequest";
import type { KnowledgeMatchResponse } from "../../shared/contracts/generated/spaces/KnowledgeMatchResponse";
import type { QuickCaptureDestination } from "../../shared/contracts/generated/spaces/QuickCaptureDestination";
import type { QuickFileCaptureRequest } from "../../shared/contracts/generated/spaces/QuickFileCaptureRequest";
import type { QuickImageBytesCaptureRequest } from "../../shared/contracts/generated/spaces/QuickImageBytesCaptureRequest";
import type { SpaceClipboardContent } from "../../shared/contracts/generated/spaces/SpaceClipboardContent";

const EDITING_MENU_COMMANDS: Readonly<Record<string, EditingCommand>> = {
  "editing.undo": "undo",
  "editing.redo": "redo",
  "editing.cut": "cut",
  "editing.copy": "copy",
  "editing.paste": "paste",
  "editing.select-all": "select-all",
};

let lastRequestedHeight = 0;

export async function readClipboardSnapshot(): Promise<SpaceClipboardContent> {
  return invokeCommand<SpaceClipboardContent>("plugin:spaces|read_space_clipboard_content");
}

export async function listDestinations(): Promise<QuickCaptureDestination[]> {
  return invokeCommand<QuickCaptureDestination[]>("plugin:spaces|list_quick_capture_destinations");
}

export async function matchQuickCaptureKnowledge(
  request: KnowledgeMatchRequest,
): Promise<KnowledgeMatchResponse> {
  return invokeCommand<KnowledgeMatchResponse>("plugin:spaces|match_quick_capture_knowledge", {
    request,
  });
}

export async function captureQuickContent(request: CaptureRequest): Promise<CaptureOutcome> {
  return invokeCommand<CaptureOutcome>("plugin:spaces|capture_quick_content", { request });
}

export async function captureQuickFile(request: QuickFileCaptureRequest): Promise<CaptureOutcome> {
  return invokeCommand<CaptureOutcome>("plugin:spaces|capture_quick_file", { request });
}

export async function captureQuickImageBytes(
  request: QuickImageBytesCaptureRequest,
): Promise<CaptureOutcome> {
  return invokeCommand<CaptureOutcome>("plugin:spaces|capture_quick_image_bytes", { request });
}

export async function undoQuickCapture(spaceId: string, expectedEditRevision: number): Promise<void> {
  await invokeCommand("plugin:spaces|undo_quick_capture", {
    spaceId,
    expectedEditRevision,
  });
}

export async function hideQuickCaptureWindow(options?: { focus?: QuickCaptureHideFocus }): Promise<void> {
  await invokeCommand("plugin:desktop|hide_quick_capture", {
    focus: options?.focus ?? "restore",
  });
}

export async function resizeQuickCaptureWindow(heightPx: number): Promise<void> {
  const rounded = Math.ceil(heightPx);
  if (!Number.isFinite(rounded) || rounded <= 0 || rounded === lastRequestedHeight) return;
  lastRequestedHeight = rounded;
  await invokeCommand("plugin:desktop|resize_quick_capture", { heightPx: rounded }).catch(() => undefined);
}

export function resolveEditingMenuCommand(commandId: string): EditingCommand | undefined {
  return EDITING_MENU_COMMANDS[commandId];
}

export async function executeQuickCaptureEditingCommand(command: EditingCommand): Promise<void> {
  await invokeCommand("plugin:desktop|execute_editing_command", { command }).catch(() => undefined);
}

async function setQuickCaptureBlurGuard(blurGuard: BlurGuardState): Promise<void> {
  await invokeCommand("plugin:desktop|set_quick_capture_blur_guard", { blurGuard });
}

export async function openCapturedNodeInMain(spaceId: string, nodeId?: string): Promise<void> {
  await invokeCommand("plugin:desktop|open_captured_node", {
    spaceId,
    nodeId: nodeId ?? null,
  });
}

export function startQuickCaptureWindowDragging(): void {
  void startCurrentWindowDragging().catch(() => undefined);
}

export function listenQuickCaptureOpened(
  handler: (payload: QuickCaptureOpenedPayload) => void,
): Promise<() => void> {
  return listenEvent(tauriEvents.quickCaptureOpened, handler);
}

export function listenQuickCaptureMenuCommand(handler: (commandId: string) => void): Promise<() => void> {
  return listenEvent(tauriEvents.commandsRun, handler);
}

export async function pickLocalFiles(): Promise<string[]> {
  await setQuickCaptureBlurGuard("active");
  try {
    const selected = await openDesktopFileDialog({ multiple: true, directory: false });
    if (!selected) return [];
    return Array.isArray(selected) ? selected : [selected];
  } finally {
    await setQuickCaptureBlurGuard("inactive").catch(() => undefined);
  }
}
