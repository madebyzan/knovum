import { beforeEach, expect, it, vi } from "vitest";

import { deferred } from "../../../../shared/__tests__/support/deferred";
import { useCanvasDocumentSession } from "../../canvas/konva/host/use-canvas-document-session";
import { canvasViewStateOperations } from "../../canvas/konva/persistence/canvas-view-state";

const ipc = vi.hoisted(() => ({ invoke: vi.fn<(command: string, args: unknown) => Promise<unknown>>() }));
vi.mock("../../../../foundation/ipc/invoke-command", () => ({ invokeCommand: ipc.invoke }));

const LOAD = "plugin:spaces|get_canvas_view_state";
const SAVE = "plugin:spaces|save_canvas_view_state";
const EMPTY_SNAPSHOT = { editRevision: 0, structure: [], layouts: [], relationStyles: [] };

beforeEach(() => ipc.invoke.mockReset());

it("reads a Space's camera from storage once, then from what this window knows", async () => {
  ipc.invoke.mockResolvedValueOnce({ x: 1, y: 2, zoom: 1 });

  expect(await canvasViewStateOperations.load("read-once")).toEqual({ x: 1, y: 2, zoom: 1 });
  expect(await canvasViewStateOperations.load("read-once")).toEqual({ x: 1, y: 2, zoom: 1 });
  expect(ipc.invoke).toHaveBeenCalledExactlyOnceWith(LOAD, { spaceId: "read-once" });
});

it("records remembered cameras synchronously and ignores stale seeds afterwards", async () => {
  canvasViewStateOperations.remember("remembered-space", { x: -180, y: 90, zoom: 0.36 });
  canvasViewStateOperations.seed("remembered-space", { x: 0, y: 0, zoom: 1 });

  expect(canvasViewStateOperations.peek("remembered-space")).toEqual({
    known: true,
    view: { x: -180, y: 90, zoom: 0.36 },
  });
  expect(await canvasViewStateOperations.load("remembered-space")).toEqual({
    x: -180,
    y: 90,
    zoom: 0.36,
  });
  expect(ipc.invoke).not.toHaveBeenCalled();
});

it("returns a camera it was asked to store before that write lands", async () => {
  const write = deferred();
  ipc.invoke.mockReturnValueOnce(write.promise);

  const saved = canvasViewStateOperations.save("written", { x: 5, y: 6, zoom: 2 });

  expect(await canvasViewStateOperations.load("written")).toEqual({ x: 5, y: 6, zoom: 2 });
  expect(ipc.invoke).toHaveBeenCalledExactlyOnceWith(SAVE, {
    request: { spaceId: "written", view: { x: 5, y: 6, zoom: 2 } },
  });
  write.resolve();
  await saved;
});

it("writes in the order made, and a failed write holds back none after it", async () => {
  const first = deferred();
  ipc.invoke.mockReturnValueOnce(first.promise).mockResolvedValueOnce(undefined);

  const failing = canvasViewStateOperations.save("ordered", { x: 1, y: 1, zoom: 1 });
  const next = canvasViewStateOperations.save("ordered", { x: 2, y: 2, zoom: 1 });
  await Promise.resolve();
  expect(ipc.invoke).toHaveBeenCalledOnce();
  first.reject(new Error("disk full"));

  await expect(failing).rejects.toThrow("disk full");
  await next;
  expect(ipc.invoke).toHaveBeenLastCalledWith(SAVE, {
    request: { spaceId: "ordered", view: { x: 2, y: 2, zoom: 1 } },
  });
  await canvasViewStateOperations.settled();
});

it("settles live viewport on flushView and ignores mismatched spaceId seeds", async () => {
  ipc.invoke.mockResolvedValue(undefined);
  let activeSpaceId = "space-flush-a";
  let liveViewport = { x: -420, y: 180, zoom: 0.5 };
  let session!: ReturnType<typeof useCanvasDocumentSession>;
  session = useCanvasDocumentSession({
    snapshot: () => EMPTY_SNAPSHOT,
    reportError: vi.fn<() => void>(),
    spaceId: () => activeSpaceId,
    persistence: () => "persisted",
    ensurePersisted: async () => undefined,
    flushLiveViewport: () => session.viewportChanged(liveViewport),
    initialViewState: () => ({ x: 0, y: 0, zoom: 0.72 }),
    loading: () => false,
  });

  await session.start();
  session.seedInitialViewState("space-flush-b", { x: 999, y: 999, zoom: 0.25 });
  expect(canvasViewStateOperations.peek("space-flush-b")).toEqual({ known: false });

  liveViewport = { x: -640, y: -320, zoom: 0.36 };
  await session.flushView();

  expect(ipc.invoke).toHaveBeenCalledWith(SAVE, {
    request: { spaceId: "space-flush-a", view: { x: -640, y: -320, zoom: 0.36 } },
  });
  activeSpaceId = "space-flush-b";
  session.dispose();
});

it("evicts cached cameras via forget() and falls back to null on out-of-range stored viewports", async () => {
  canvasViewStateOperations.remember("evict-me", { x: 10, y: 20, zoom: 1 });
  expect(canvasViewStateOperations.peek("evict-me")).toEqual({
    known: true,
    view: { x: 10, y: 20, zoom: 1 },
  });
  canvasViewStateOperations.forget("evict-me");
  expect(canvasViewStateOperations.peek("evict-me")).toEqual({ known: false });

  ipc.invoke.mockResolvedValueOnce({ x: 0, y: 0, zoom: 999 });
  await expect(canvasViewStateOperations.load("corrupt-zoom-space")).resolves.toBeNull();
});
