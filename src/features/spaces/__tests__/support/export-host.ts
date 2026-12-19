import { afterEach, beforeEach, vi } from "vitest";

import { clearTauriIpcMocks, mockTauriInvoke } from "../../../../foundation/ipc/testing";
import { createSpaceNode } from "../../canvas/core/node";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";

/** The Tauri surface an export touches: engine commands and the save dialog. */
export const exportHost = {
  invoke: vi.fn<(command: string, args: unknown) => Promise<unknown>>(),
  save: vi.fn<(options: unknown) => Promise<string | null>>(),
};

export const tauriDialogs = { saveDesktopFileDialog: exportHost.save };

export function useExportHostIpc() {
  beforeEach(() => mockTauriInvoke(exportHost.invoke));
  afterEach(() => clearTauriIpcMocks());
}

export function canvasNode(nodeId: string, data: SpaceCanvasNode["data"]): SpaceCanvasNode {
  return createSpaceNode(data, { x: 0, y: 0 }, nodeId);
}
