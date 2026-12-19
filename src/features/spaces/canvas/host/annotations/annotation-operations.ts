import { invokeCommand } from "../../../../../foundation/ipc/invoke-command";
import type { AnnotationKind } from "../../../../../shared/contracts/generated/spaces/AnnotationKind";
import type { AnnotationStyle } from "../../../../../shared/contracts/generated/spaces/AnnotationStyle";
import type { CreateNodeAnnotationRequest } from "../../../../../shared/contracts/generated/spaces/CreateNodeAnnotationRequest";
import type { DeleteNodeAnnotationRequest } from "../../../../../shared/contracts/generated/spaces/DeleteNodeAnnotationRequest";
import type { ListNodeAnnotationsRequest } from "../../../../../shared/contracts/generated/spaces/ListNodeAnnotationsRequest";
import type { NodeAnnotation } from "../../../../../shared/contracts/generated/spaces/NodeAnnotation";
import type { UpdateNodeAnnotationRequest } from "../../../../../shared/contracts/generated/spaces/UpdateNodeAnnotationRequest";
import type { StrictOmit } from "../../../../../shared/contracts/strict-omit";
import type { KnowledgeLocator } from "../../../model/knowledge/schema/chunk";

export type SpaceNodeAnnotation = StrictOmit<NodeAnnotation, "locator"> & {
  locator: KnowledgeLocator;
};

export interface CreateSpaceAnnotationInput extends StrictOmit<CreateNodeAnnotationRequest, "locator"> {
  kind: AnnotationKind;
  locator: KnowledgeLocator;
  style: AnnotationStyle;
}

export interface UpdateSpaceAnnotationInput extends StrictOmit<
  UpdateNodeAnnotationRequest,
  "body" | "style" | "promotedNodeId"
> {
  body?: string;
  style?: AnnotationStyle;
  promotedNodeId?: string | null;
}

export function listNodeAnnotations(spaceId: string, nodeId: string): Promise<SpaceNodeAnnotation[]> {
  const request: ListNodeAnnotationsRequest = { spaceId, nodeId };
  return invokeCommand("plugin:spaces|list_node_annotations", { request });
}

export function createNodeAnnotation(input: CreateSpaceAnnotationInput): Promise<SpaceNodeAnnotation> {
  const request: CreateNodeAnnotationRequest = input;
  return invokeCommand("plugin:spaces|create_node_annotation", { request });
}

export function updateNodeAnnotation(input: UpdateSpaceAnnotationInput): Promise<SpaceNodeAnnotation> {
  const request: Partial<UpdateNodeAnnotationRequest> &
    Pick<UpdateNodeAnnotationRequest, "spaceId" | "annotationId"> = {
    spaceId: input.spaceId,
    annotationId: input.annotationId,
  };
  if (input.body !== undefined) request.body = input.body;
  if (input.style !== undefined) request.style = input.style;
  if (input.promotedNodeId !== undefined) request.promotedNodeId = input.promotedNodeId;
  return invokeCommand("plugin:spaces|update_node_annotation", { request });
}

export function deleteNodeAnnotation(spaceId: string, annotationId: string): Promise<void> {
  const request: DeleteNodeAnnotationRequest = { spaceId, annotationId };
  return invokeCommand("plugin:spaces|delete_node_annotation", { request });
}
