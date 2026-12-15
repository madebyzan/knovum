import { getCurrentWindow } from "@tauri-apps/api/window";
import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import { LazyStore } from "@tauri-apps/plugin-store";

import { invokeCommand } from "../foundation/ipc/invoke-command";
import { listenEvent } from "../foundation/ipc/listen-event";
import type { QuickCaptureOpenedPayload } from "../shared/contracts/generated/core/QuickCaptureOpenedPayload";
import { tauriEvents } from "../shared/contracts/generated/core/tauri-events";
import type { CaptureOutcome } from "../shared/contracts/generated/spaces/CaptureOutcome";
import type { CaptureRequest } from "../shared/contracts/generated/spaces/CaptureRequest";
import type { KnowledgeMatchRequest } from "../shared/contracts/generated/spaces/KnowledgeMatchRequest";
import type { KnowledgeMatchResponse } from "../shared/contracts/generated/spaces/KnowledgeMatchResponse";
import type { QuickCaptureDestination } from "../shared/contracts/generated/spaces/QuickCaptureDestination";
import type { QuickFileCaptureRequest } from "../shared/contracts/generated/spaces/QuickFileCaptureRequest";
import type { QuickImageBytesCaptureRequest } from "../shared/contracts/generated/spaces/QuickImageBytesCaptureRequest";
import type { SpaceClipboardContent } from "../shared/contracts/generated/spaces/SpaceClipboardContent";

const settingsStore = new LazyStore("settings.json", { autoSave: false });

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

export async function hideQuickCaptureWindow(restoreFocus = true): Promise<void> {
  await invokeCommand("plugin:desktop|hide_quick_capture", { restoreFocus });
}

export async function setQuickCaptureBlurGuard(active: boolean): Promise<void> {
  await invokeCommand("plugin:desktop|set_quick_capture_blur_guard", { active });
}

export async function openCapturedNodeInMain(spaceId: string, nodeId?: string): Promise<void> {
  await invokeCommand("plugin:desktop|open_captured_node", {
    spaceId,
    nodeId: nodeId ?? null,
  });
}

export function startPanelDragging(): void {
  void getCurrentWindow().startDragging().catch(() => undefined);
}

export function listenQuickCaptureOpened(
  handler: (payload: QuickCaptureOpenedPayload) => void,
): Promise<() => void> {
  return listenEvent(tauriEvents.quickCaptureOpened, handler);
}

export function listenOsFileDrop(
  onHover: (hovering: boolean) => void,
  onDrop: (paths: string[]) => void,
): Promise<() => void> {
  return getCurrentWindow().onDragDropEvent((event) => {
    if (event.payload.type === "over" || event.payload.type === "enter") {
      onHover(true);
    } else if (event.payload.type === "leave") {
      onHover(false);
    } else if (event.payload.type === "drop") {
      onHover(false);
      if (event.payload.paths.length > 0) {
        onDrop(event.payload.paths);
      }
    }
  });
}

export async function pickLocalFiles(): Promise<string[]> {
  await setQuickCaptureBlurGuard(true);
  try {
    const selected = await openFileDialog({ multiple: true, directory: false });
    if (!selected) return [];
    return Array.isArray(selected) ? selected : [selected];
  } finally {
    await setQuickCaptureBlurGuard(false).catch(() => undefined);
  }
}

export async function readPreferredAppearance(): Promise<{ theme?: string; locale?: string }> {
  try {
    const raw = await settingsStore.get<{ value?: { theme?: string; locale?: string } }>(
      "preferences",
    );
    return {
      theme: raw?.value?.theme,
      locale: raw?.value?.locale,
    };
  } catch {
    return {};
  }
}
