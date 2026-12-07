import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import type { GeneratedVideoMetadata } from "../../../shared/contracts/generated/spaces/GeneratedVideoMetadata";
import type { GroundedDocumentMetadata as WireMetadata } from "../../../shared/contracts/generated/spaces/GroundedDocumentMetadata";
import type { VisualizationMetadata } from "../../../shared/contracts/generated/spaces/VisualizationMetadata";
import {
  parseGroundedDocumentMetadata,
  type GroundedDocumentMetadata,
} from "../model/knowledge/derivation-metadata";

export async function loadGroundedDocumentMetadata(nodeId: string): Promise<GroundedDocumentMetadata | null> {
  const value = await invokeCommand<WireMetadata | null>("plugin:spaces|get_grounded_document_metadata", {
    nodeId,
  });
  return parseGroundedDocumentMetadata(value);
}

export function loadVisualizationMetadata(nodeId: string) {
  return invokeCommand<VisualizationMetadata | null>("plugin:spaces|get_visualization_metadata", { nodeId });
}

export function loadGeneratedVideoMetadata(nodeId: string) {
  return invokeCommand<GeneratedVideoMetadata | null>("plugin:spaces|get_generated_video_metadata", {
    nodeId,
  });
}
