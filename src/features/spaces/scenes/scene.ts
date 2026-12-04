import type { RelationKind } from "../../../shared/contracts/generated/spaces/RelationKind";
import type { RelationStatus } from "../../../shared/contracts/generated/spaces/RelationStatus";
import type { SpaceSavedViewFilter } from "../model/knowledge/saved-view-filter";

export interface SpaceScene {
  id: string;
  spaceId: string;
  title: string;
  thumbnailPath: string | null;
  viewportX: number;
  viewportY: number;
  viewportZoom: number;
  orderIndex: number;
  focusStructureNodeIds: string[];
  relationKinds: RelationKind[];
  relationStatuses: RelationStatus[];
  queryFilter: SpaceSavedViewFilter;
  createdAt: number;
  updatedAt: number;
}
