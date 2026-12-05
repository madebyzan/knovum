import type { RelationKind } from "../../../../shared/contracts/generated/spaces/RelationKind";
import type { RelationStatus } from "../../../../shared/contracts/generated/spaces/RelationStatus";
import type { SpaceKnowledgeObjectStatus } from "./object-types";

export interface SpaceSavedViewFilter {
  text?: string | undefined;
  tags?: string[] | undefined;
  objectTypeIds?: string[] | undefined;
  statuses?: SpaceKnowledgeObjectStatus[] | undefined;
  relationKinds?: RelationKind[] | undefined;
  relationStatuses?: RelationStatus[] | undefined;
}
