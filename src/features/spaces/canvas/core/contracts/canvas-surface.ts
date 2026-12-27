import type { CanvasPreferences } from "../../../../../shared/contracts/generated/core/CanvasPreferences";
import type { SpaceCanvasNode } from "../../../model/nodes/canvas-node";
import type { SpaceRelation } from "../../../model/relations/relation";
import type { SpaceEditSnapshot } from "../../../model/structure/schema/edit-snapshot";
import type { CanvasPreviewPolicy } from "../preview-policy";
import type { CanvasDocumentV1, CanvasNodeLayoutV1 } from "../schema/document";
import type { CanvasHostEvents } from "./canvas-editor";
import type { CanvasTool } from "./canvas-tool";

export interface CanvasSceneInput {
  editSnapshot: SpaceEditSnapshot;
  nodes: readonly SpaceCanvasNode[];
  relations: readonly SpaceRelation[];
  /** How many sources of each item changed since it was kept, from the knowledge it carries. */
  sourceUpdateCounts: ReadonlyMap<string, number>;
  /** Nodes carrying live status overlays (running/pending/failed enrichment, media analysis, image edits, open tabs). */
  liveOverlayNodeIds?: ReadonlySet<string>;
}

export interface CanvasSurfaceProps {
  spaceId: string;
  background: CanvasPreferences;
  document: CanvasDocumentV1;
  events: CanvasHostEvents;
  focusNodeIds: readonly string[];
  groupScopePath: readonly string[];
  interactionEnabled: boolean;
  navigationEnabled: boolean;
  renderingEnabled: boolean;
  canCommitCanvasGestures: boolean;
  tool: CanvasTool;
  sceneInput: CanvasSceneInput;
}

export interface CanvasNodeContentSlotProps {
  interactive: boolean;
  layout: CanvasNodeLayoutV1;
  node: SpaceCanvasNode;
  previewPolicy: CanvasPreviewPolicy;
  selected: boolean;
}
