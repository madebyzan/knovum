import { invokeCommand } from "../../../../foundation/ipc/invoke-command";
import type { AnnotationKind } from "../../contracts/generated/AnnotationKind";
import type { AnnotationStyle } from "../../contracts/generated/AnnotationStyle";
import type { NodeAnnotation } from "../../contracts/generated/NodeAnnotation";
import type { KnowledgeLocator } from "../model/schema/chunk";

export type SpaceNodeAnnotation = Omit<NodeAnnotation, "locator"> & {
  locator: KnowledgeLocator;
};

export interface CreateSpaceAnnotationInput {
  id: string;
  spaceId: string;
  nodeId: string;
  sourceRevision: string;
  kind: AnnotationKind;
  locator: KnowledgeLocator;
  quote: string;
  body: string;
  style: AnnotationStyle;
}

export interface UpdateSpaceAnnotationInput {
  spaceId: string;
  annotationId: string;
  body?: string;
  style?: AnnotationStyle;
  promotedNodeId?: string | null;
}

export function listNodeAnnotations(spaceId: string, nodeId: string): Promise<SpaceNodeAnnotation[]> {
  return invokeCommand("plugin:spaces|list_node_annotations", {
    request: { spaceId, nodeId },
  });
}

export function createNodeAnnotation(input: CreateSpaceAnnotationInput): Promise<SpaceNodeAnnotation> {
  return invokeCommand("plugin:spaces|create_node_annotation", { request: input });
}

export function updateNodeAnnotation(input: UpdateSpaceAnnotationInput): Promise<SpaceNodeAnnotation> {
  const request: Record<string, unknown> = {
    spaceId: input.spaceId,
    annotationId: input.annotationId,
  };
  if (input.body !== undefined) request.body = input.body;
  if (input.style !== undefined) request.style = input.style;
  if (input.promotedNodeId !== undefined) request.promotedNodeId = input.promotedNodeId;
  return invokeCommand("plugin:spaces|update_node_annotation", { request });
}

export function deleteNodeAnnotation(spaceId: string, annotationId: string): Promise<void> {
  return invokeCommand("plugin:spaces|delete_node_annotation", {
    request: { spaceId, annotationId },
  });
}
