import { formatDurationMs } from "../../../foundation/media/format-duration";
import { captureVideoFrameAsset } from "../assets/asset-operations";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import type { SpaceImagePayload, SpaceVideoPayload } from "../model/nodes/node-payload";
import { addPassageNode } from "../session/import/passage-capture";
import { buildSourceReaderLocator } from "../session/source-reader-target";

export type VideoFrameCaptureState = "idle" | "capturing" | "captured";

/** Minimum non-empty media locator span (1 s), matching transcript range locators and Rust validation. */
const FRAME_LOCATOR_SPAN_MS = 1_000;

/**
 * Extracts a full-resolution PNG frame at `timestampMs` from a Space video and adds it as a
 * Canvas Image Node carrying exact media-timestamp provenance (`derives-from` + `SourceEvidence`).
 */
export async function captureVideoFrameToCanvas(
  sourceNode: SpaceCanvasNode<SpaceVideoPayload>,
  timestampMs: number,
): Promise<SpaceCanvasNode | undefined> {
  const safeMs = Math.max(0, Math.round(timestampMs));
  const captured = await captureVideoFrameAsset(sourceNode.data.assetPath, safeMs);
  const stamp = formatDurationMs(safeMs);
  const title = `${sourceNode.data.title} · ${stamp}`;
  const seconds = Math.floor(safeMs / 1_000);
  const payload: SpaceImagePayload = {
    kind: "image",
    title,
    fileName: `video-frame-${seconds}s.png`,
    assetPath: captured.path,
    sourceRevision: captured.sourceRevision,
    intrinsicWidth: captured.width,
    intrinsicHeight: captured.height,
  };
  const quote = `Video · ${stamp}`;
  const locator = buildSourceReaderLocator(
    sourceNode.data,
    { kind: "media", startMs: safeMs, endMs: safeMs + FRAME_LOCATOR_SPAN_MS },
    quote,
  );
  return addPassageNode(payload, [{ nodeId: sourceNode.id, locator, quote }]);
}
