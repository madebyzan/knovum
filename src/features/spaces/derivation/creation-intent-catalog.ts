import {
  decideCreationIntents,
  type CreationIntentDecisions,
} from "../actions/catalog/creation-intent-definitions";
import { creationSources } from "../actions/catalog/creation-source";
import { canDeriveImageSet } from "../actions/image-sets";
import { isSpaceSemanticNode } from "../model/knowledge/semantic-node";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import { canRemoveImageBackground } from "./image-cutout";
import { canAddVideoSubtitles } from "./subtitled-video";

export function creationIntentCatalog(nodes: readonly SpaceCanvasNode[]) {
  const single = nodes.length === 1 ? nodes[0] : undefined;
  const sources = creationSources(nodes);
  const decisions: CreationIntentDecisions = decideCreationIntents({
    selectionCount: nodes.length,
    semanticCount: nodes.filter(isSpaceSemanticNode).length,
    sourceCount: sources.length,
    imageCount: nodes.filter(({ data }) => data.kind === "image" && data.sourceRevision).length,
    canRemoveBackground: canRemoveImageBackground(single),
    canDeriveImageSet: canDeriveImageSet(single),
    canAddVideoSubtitles: canAddVideoSubtitles(single),
  });
  return { decisions, single, sources };
}
