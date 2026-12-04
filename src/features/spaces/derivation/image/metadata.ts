import { invokeCommand } from "../../../../foundation/ipc/invoke-command";
import type { VisualizationMetadata } from "../../../../shared/contracts/generated/spaces/VisualizationMetadata";

export function loadVisualizationMetadata(nodeId: string) {
  return invokeCommand<VisualizationMetadata | null>("plugin:spaces|get_visualization_metadata", { nodeId });
}
