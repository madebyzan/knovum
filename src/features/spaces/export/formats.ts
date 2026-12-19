import { listExportFormats } from "../assets/export/ipc";
import type { ExportFormats } from "../assets/export/target";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import { payloadExports } from "./payloads";

export type { ExportFormats };

/**
 * The formats one resource admits, its own format first.
 *
 * A converted document, picture or recording carries the same content as its
 * source, so it belongs to the file being saved rather than to a second
 * resource on the canvas. Which formats exist is answered by whoever owns the
 * bytes: the Renderer for content it already holds, the engine for everything
 * it can read or assemble. The two never offer the same format, so this is a
 * concatenation rather than a merge. Content the engine cannot read admits
 * nothing and says why.
 */
export async function nodeExportFormats(spaceId: string, node: SpaceCanvasNode): Promise<ExportFormats> {
  const engine = await listExportFormats(spaceId, node.id);
  return {
    formats: [...payloadExports(node.data).map(({ extension }) => extension), ...engine.formats],
    unavailable: engine.unavailable,
  };
}

/** A section is an arrangement, so its only format is the outline of what it holds. */
export const SECTION_EXPORT_FORMATS: ExportFormats = { formats: ["json"], unavailable: null };
