import { open } from "@tauri-apps/plugin-dialog";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { invokeCommand } from "../../../../foundation/ipc/invoke-command";
import type { CanvasExchangePort, CanvasMirrorExport } from "../canvas-exchange-port";
import { mirrorSpaceToFolder } from "../transfer";

const bridge = vi.hoisted(() => ({
  invoke: vi.fn<typeof invokeCommand>(),
}));

vi.mock("../../../../foundation/ipc/invoke-command", () => ({ invokeCommand: bridge.invoke }));
vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: vi.fn<typeof open>(),
  save: vi.fn<() => Promise<null>>(),
}));

const mirror: CanvasMirrorExport = {
  document: { nodes: [] },
  resources: [],
  notes: [{ id: "note", kind: "note", title: "Synthesis", tags: [], text: "Summary" }],
};

function exchange(): CanvasExchangePort {
  return {
    importJsonCanvas: vi.fn<CanvasExchangePort["importJsonCanvas"]>(),
    exportJsonCanvas: vi.fn<CanvasExchangePort["exportJsonCanvas"]>(),
    exportMirror: vi.fn<CanvasExchangePort["exportMirror"]>().mockResolvedValue(mirror),
  };
}

describe("Space mirror transfer", () => {
  beforeEach(() => {
    bridge.invoke.mockReset();
    vi.mocked(open).mockReset();
  });

  it("asks for a folder with recursive access and sends the mirror to Rust", async () => {
    vi.mocked(open).mockResolvedValue("/repositories/research");

    await expect(mirrorSpaceToFolder(exchange(), "space")).resolves.toBe(true);

    expect(open).toHaveBeenCalledWith({ directory: true, multiple: false, recursive: true });
    expect(bridge.invoke).toHaveBeenCalledWith("plugin:spaces|mirror_space_to_folder", {
      request: {
        directoryPath: "/repositories/research",
        spaceId: "space",
        document: mirror.document,
        resources: mirror.resources,
        notes: mirror.notes,
      },
    });
  });

  it("writes nothing when the folder dialog is cancelled", async () => {
    vi.mocked(open).mockResolvedValue(null);

    await expect(mirrorSpaceToFolder(exchange(), "space")).resolves.toBe(false);

    expect(bridge.invoke).not.toHaveBeenCalled();
  });
});
