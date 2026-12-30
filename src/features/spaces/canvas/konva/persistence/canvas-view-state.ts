import { z } from "zod";

import { logDesktopWarn } from "../../../../../foundation/desktop/logger";
import { invokeCommand } from "../../../../../foundation/ipc/invoke-command";
import type { CanvasViewport } from "../../core/contracts/canvas-editor-port";

const canvasViewStateSchema = z
  .object({
    x: z.number().finite().min(-1_000_000_000).max(1_000_000_000),
    y: z.number().finite().min(-1_000_000_000).max(1_000_000_000),
    zoom: z.number().finite().min(0.05).max(16),
  })
  .strict();

/**
 * Single authoritative in-memory camera registry for every Space this window has shown or moved.
 * The window is the only writer of view state, so returning to any Space immediately restores the
 * exact last camera without a round-trip or stale projection overwrite, while IPC writes reach
 * SQLite in order.
 */
const views = new Map<string, CanvasViewport | null>();
let writes = Promise.resolve();

function parseStoredView(spaceId: string, view: CanvasViewport | null): CanvasViewport | null {
  if (view === null) return null;
  const parsed = canvasViewStateSchema.safeParse(view);
  if (parsed.success) return parsed.data;
  void logDesktopWarn(
    `Ignoring invalid stored canvas viewport for Space ${spaceId}: ${parsed.error.message}`,
  );
  return null;
}

export const canvasViewStateOperations = {
  peek(spaceId: string): { known: true; view: CanvasViewport | null } | { known: false } {
    if (!views.has(spaceId)) return { known: false };
    return { known: true, view: views.get(spaceId)! };
  },
  seed(spaceId: string, view: CanvasViewport | null | undefined) {
    if (view === undefined || views.has(spaceId)) return;
    views.set(spaceId, parseStoredView(spaceId, view));
  },
  /** Records the user's latest camera synchronously in memory before the debounced IPC write. */
  remember(spaceId: string, view: CanvasViewport) {
    views.set(spaceId, canvasViewStateSchema.parse(view));
  },
  forget(spaceId: string) {
    views.delete(spaceId);
  },
  async load(spaceId: string): Promise<CanvasViewport | null> {
    if (views.has(spaceId)) return views.get(spaceId)!;
    const source = await invokeCommand<CanvasViewport | null>("plugin:spaces|get_canvas_view_state", {
      spaceId,
    });
    // A camera written while this read was in flight is newer than what the read returned.
    if (!views.has(spaceId)) views.set(spaceId, parseStoredView(spaceId, source));
    return views.get(spaceId)!;
  },
  save(spaceId: string, view: CanvasViewport): Promise<void> {
    const parsed = canvasViewStateSchema.parse(view);
    views.set(spaceId, parsed);
    const write = writes.then(() =>
      invokeCommand<void>("plugin:spaces|save_canvas_view_state", { request: { spaceId, view: parsed } }),
    );
    // A failed write is reported to its caller and must not hold back the writes after it.
    writes = write.catch(() => undefined);
    return write;
  },
  /** Resolves once every write made so far has reached the database or failed to its caller. */
  settled(): Promise<void> {
    return writes;
  },
};
