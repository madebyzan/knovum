import type Konva from "konva";

import type { SpaceCanvasNode } from "../../../model/nodes/canvas-node";
import type { CanvasNodeFrameUpdate, CanvasNodeLayoutV1 } from "../../core/schema/document";
import type { CanvasGestureUpdate } from "./canvas-gesture-update";
import { captureCanvasNodeRefs, restoreCanvasNodeFrames } from "./canvas-node-access";
import type { CanvasGestureFeedback, CanvasSnapAnchor, CanvasSnapGuide } from "./canvas-snapping";
import { captureCanvasTransformTargets, projectCanvasTransformUpdates } from "./canvas-transform-projection";
import { projectResizeFeedback } from "./proportional-resize-feedback";
import type { CanvasResizeSnapFeedback } from "./resize-snap-guides";

interface NodeGestureControllerOptions {
  layouts(): readonly CanvasNodeLayoutV1[];
  nodes(): readonly SpaceCanvasNode[];
  previewFrames(updates: readonly CanvasGestureUpdate[]): void;
  selectedNodeIds(): ReadonlySet<string>;
  stage(): Konva.Stage | undefined;
  updateFeedback(feedback: CanvasGestureFeedback | undefined): void;
  zoom(): number;
}

export class NodeGestureController {
  constructor(private readonly options: NodeGestureControllerOptions) {}

  async endTransform() {
    const updates = this.transformedLayouts();
    this.transforming = false;
    this.proportionalAnchor = undefined;
    this.resizeGuides = [];
    this.resizeAnchors = [];
    this.options.previewFrames(updates);
    this.options.updateFeedback(undefined);
    return updates;
  }

  releaseTransformTargets() {
    this.transformTargets = [];
  }

  readonly previewTransform = (proportionalAnchor?: string) => {
    this.transforming = true;
    this.proportionalAnchor = proportionalAnchor;
    const updates = this.transformedLayouts();
    this.options.previewFrames(updates);
    const frame = updates[0]?.frame;
    this.options.updateFeedback(
      frame
        ? projectResizeFeedback({
            frame,
            snapGuides: this.resizeGuides,
            snapAnchors: this.resizeAnchors,
            zoom: this.options.zoom(),
            proportionalAnchor,
          })
        : undefined,
    );
  };

  beginTransform() {
    this.transformTargets = captureCanvasTransformTargets({
      layouts: this.options.layouts(),
      nodes: this.options.nodes(),
      selectedNodeIds: this.options.selectedNodeIds(),
      stage: this.options.stage(),
    });
  }

  readonly updateResizeGuides = (feedback: CanvasResizeSnapFeedback | readonly CanvasSnapGuide[]) => {
    if (Array.isArray(feedback)) {
      this.resizeGuides = feedback;
      this.resizeAnchors = [];
      return;
    }
    const structured = feedback as CanvasResizeSnapFeedback;
    this.resizeGuides = structured.guides;
    this.resizeAnchors = structured.anchors;
  };

  cancelActiveGesture() {
    if (!this.transforming) return false;
    const frameUpdates = this.options
      .layouts()
      .filter(({ nodeId }) => this.options.selectedNodeIds().has(nodeId))
      .map(({ nodeId, frame }) => ({ nodeId, frame }));
    const gestureNodeById = new Map(
      this.transformTargets.map(({ content, node }) => [content.id, node] as const),
    );
    this.transforming = false;
    this.proportionalAnchor = undefined;
    this.resizeGuides = [];
    this.resizeAnchors = [];
    this.restoreFrames(frameUpdates, gestureNodeById);
    this.transformTargets = [];
    this.options.previewFrames([]);
    this.options.updateFeedback(undefined);
    return true;
  }

  restoreFrames(
    updates: readonly CanvasNodeFrameUpdate[],
    nodes = captureCanvasNodeRefs(
      this.options.stage(),
      updates.map(({ nodeId }) => nodeId),
    ),
  ) {
    restoreCanvasNodeFrames(updates, nodes);
  }

  private transformedLayouts() {
    return projectCanvasTransformUpdates({
      proportionalAnchor: this.proportionalAnchor,
      targets: this.transformTargets,
    });
  }

  private resizeGuides: readonly CanvasSnapGuide[] = [];
  private resizeAnchors: readonly CanvasSnapAnchor[] = [];
  private transforming = false;
  private proportionalAnchor: string | undefined;
  private transformTargets: ReturnType<typeof captureCanvasTransformTargets> = [];
}
