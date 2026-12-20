import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import type { GeneratedVideoProvenance } from "../../../shared/contracts/generated/spaces/GeneratedVideoProvenance";
import type { GroundedDocumentProvenance as WireProvenance } from "../../../shared/contracts/generated/spaces/GroundedDocumentProvenance";
import type { VisualizationProvenance } from "../../../shared/contracts/generated/spaces/VisualizationProvenance";
import {
  parseGroundedDocumentProvenance,
  type GroundedDocumentProvenance,
} from "../model/knowledge/derivation-provenance";

export async function loadGroundedDocumentProvenance(
  nodeId: string,
): Promise<GroundedDocumentProvenance | null> {
  const value = await invokeCommand<WireProvenance | null>("plugin:spaces|get_grounded_document_provenance", {
    nodeId,
  });
  return parseGroundedDocumentProvenance(value);
}

export function loadVisualizationProvenance(nodeId: string) {
  return invokeCommand<VisualizationProvenance | null>("plugin:spaces|get_visualization_provenance", {
    nodeId,
  });
}

export function loadGeneratedVideoProvenance(nodeId: string) {
  return invokeCommand<GeneratedVideoProvenance | null>("plugin:spaces|get_generated_video_provenance", {
    nodeId,
  });
}
