import { type Component, type InjectionKey } from "vue";

import type { SpaceCanvasNode } from "../../../model/nodes/canvas-node";

/**
 * Capability components and predicates composed at L4 (`workspace/`) and consumed inside shared
 * reading/document inspection surfaces without creating sibling L3 dependencies.
 */
export interface SpaceCapabilityComponents {
  readonly DerivedInspection?: Component;
  readonly DocumentPublications?: Component;
  readonly ExportMenu?: Component;
  readonly KnowledgeObjectReadingSurface?: Component;
  readonly MediaKnowledge?: Component;
  readonly NodeKnowledgeSections?: Component;
  readonly NodeTranscriptionAction?: Component;
  readonly NodeTranslationMenu?: Component;
  readonly RelatedContent?: Component;
  readonly SourceReader?: Component;
  readonly isTranslatableNode?: (node: SpaceCanvasNode) => boolean;
}

export const SPACE_CAPABILITY_COMPONENTS_KEY: InjectionKey<SpaceCapabilityComponents> = Symbol(
  "space-capability-components",
);
