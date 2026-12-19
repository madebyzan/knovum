import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearTauriIpcMocks, mockTauriInvoke } from "../../../../foundation/ipc/testing";

const bridge = vi.hoisted(() => ({ invoke: vi.fn<(...args: unknown[]) => Promise<void>>() }));
const logs = vi.hoisted(() => ({ error: vi.fn<(message: string) => Promise<void>>() }));
vi.mock("../../../../foundation/desktop/logger", () => ({ logDesktopError: logs.error }));
import { cleanupDeletedSpaceAssets, removeSpaceAsset, removeSpaceAssets } from "../asset-operations";

beforeEach(() => {
  bridge.invoke.mockReset();
  bridge.invoke.mockResolvedValue(undefined);
  mockTauriInvoke(bridge.invoke);
  logs.error.mockReset();
  logs.error.mockResolvedValue(undefined);
});
afterEach(() => clearTauriIpcMocks());

describe("batch asset cleanup", () => {
  it("deduplicates candidates into one IPC request", async () => {
    await removeSpaceAssets(["/assets/a", "/assets/b", "/assets/a"]);
    expect(bridge.invoke).toHaveBeenCalledOnce();
    expect(bridge.invoke).toHaveBeenCalledWith("plugin:spaces|remove_assets", {
      sourcePaths: ["/assets/a", "/assets/b"],
    });
  });
  it("does not query references for an empty batch", async () => {
    await removeSpaceAssets([]);
    expect(bridge.invoke).not.toHaveBeenCalled();
  });
  it("uses the same batch boundary for one file and preserves failures", async () => {
    const failure = new Error("asset is referenced");
    bridge.invoke.mockRejectedValue(failure);
    await expect(removeSpaceAsset("/assets/a")).rejects.toBe(failure);
    expect(bridge.invoke).toHaveBeenCalledWith("plugin:spaces|remove_assets", { sourcePaths: ["/assets/a"] });
  });

  it("reports post-commit cleanup failures without replacing the committed result", async () => {
    bridge.invoke.mockRejectedValue(new Error("file is locked"));

    await expect(cleanupDeletedSpaceAssets(["/assets/a"])).resolves.toBeUndefined();

    expect(logs.error).toHaveBeenCalledWith(expect.stringContaining("file is locked"));
  });
});
