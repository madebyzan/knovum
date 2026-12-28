import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  windowLabel: "main",
  windowListen:
    vi.fn<(event: string, handler: (event: { payload: unknown }) => void) => Promise<() => void>>(),
  emitTo: vi.fn<(target: string, event: string, payload: unknown) => Promise<void>>(),
  globalListen: vi.fn<() => Promise<() => void>>(),
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    label: mocks.windowLabel,
    listen: mocks.windowListen,
  }),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: mocks.globalListen,
  emitTo: mocks.emitTo,
}));

import { tauriEvents } from "../../../shared/contracts/generated/core/tauri-events";
import { emitEventToCurrentWindow, listenEvent } from "../listen-event";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.windowLabel = "main";
});

describe("window-scoped Tauri event IPC", () => {
  it("subscribes through getCurrentWindow().listen rather than global EventTarget::Any sniffing", async () => {
    const unlisten = vi.fn<() => void>();
    mocks.windowListen.mockImplementation(async (_event, cb) => {
      cb({ payload: "editing.paste" });
      return unlisten;
    });

    const received: string[] = [];
    const dispose = await listenEvent(tauriEvents.commandsRun, (commandId) => received.push(commandId));

    expect(mocks.globalListen).not.toHaveBeenCalled();
    expect(mocks.windowListen).toHaveBeenCalledTimes(1);
    expect(mocks.windowListen.mock.calls[0]?.[0]).toBe(tauriEvents.commandsRun);
    expect(received).toEqual(["editing.paste"]);

    dispose();
    expect(unlisten).toHaveBeenCalledOnce();
  });

  it("emits targeted events strictly to the current window label", async () => {
    mocks.windowLabel = "quick-capture";
    mocks.emitTo.mockResolvedValue();

    await emitEventToCurrentWindow(tauriEvents.commandsRun, "editing.paste");

    expect(mocks.emitTo).toHaveBeenCalledWith("quick-capture", tauriEvents.commandsRun, "editing.paste");
  });
});
