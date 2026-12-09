import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import type { NodeWikiLinksProjection } from "../../../shared/contracts/generated/spaces/NodeWikiLinksProjection";

export function getNodeWikiLinks(spaceId: string, nodeId: string): Promise<NodeWikiLinksProjection> {
  return invokeCommand<NodeWikiLinksProjection>("plugin:spaces|get_node_wikilinks", {
    spaceId,
    nodeId,
  });
}
