import type { PublishRecord } from "../../../shared/contracts/generated/spaces/PublishRecord";
import { listPublishRecords } from "./publish-ipc";

export function loadNodePublishRecords(spaceId: string, nodeId: string): Promise<PublishRecord[]> {
  return listPublishRecords({
    spaceId,
    nodeId,
    platformId: null,
    limit: 50,
  });
}
