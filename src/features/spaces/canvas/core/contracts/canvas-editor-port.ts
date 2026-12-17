import type { AlignmentEdge } from "../../../../../shared/contracts/generated/spaces/AlignmentEdge";
import type { AutoLayoutFlow } from "../../../../../shared/contracts/generated/spaces/AutoLayoutFlow";
import type { DistributionAxis } from "../../../../../shared/contracts/generated/spaces/DistributionAxis";
import type { ReorderDirection } from "../../../../../shared/contracts/generated/spaces/ReorderDirection";
import type {
  CanvasDocumentV1,
  CanvasNodeAppearance,
  CanvasNodeSizingMode,
  CanvasRelationColor,
} from "../schema/document";

export interface CanvasPoint {
  x: number;
  y: number;
}

export interface CanvasViewport extends CanvasPoint {
  zoom: number;
}

export interface CanvasNodePlacement extends CanvasPoint {
  id: string;
}

export interface CanvasSelectionSnapshot {
  nodeIds: readonly string[];
  structureNodeIds: readonly string[];
  nodePlacements: readonly CanvasNodePlacement[];
  relationIds: readonly string[];
  singleNodeAppearance?: CanvasNodeAppearance;
  bounds?: CanvasRect;
}

export type CanvasLayerMove = ReorderDirection;
export type CanvasAlignMode = AlignmentEdge;
export type CanvasDistributeMode = DistributionAxis;

export interface CanvasRect extends CanvasPoint {
  width: number;
  height: number;
}

export interface CanvasContentHeightMeasurement {
  contentRevision: string | null;
  height: number;
  sizingMode: CanvasNodeSizingMode;
  typographyScale: number;
  width: number;
}

export interface CanvasEditorPort {
  cancelInteraction(): void;
  suspendInteraction(): void;
  focus(): void;
  copySelection(): Promise<void>;
  cutSelection(): Promise<void>;
  pasteSelection(): Promise<boolean>;
  deleteSelection(): Promise<void>;
  duplicateSelection(): Promise<void>;
  nudgeSelection(offset: CanvasPoint): void;
  moveSelectionLayer(mode: CanvasLayerMove): void;
  alignSelection(mode: CanvasAlignMode): Promise<void>;
  autoLayoutSelection(flow: AutoLayoutFlow): Promise<void>;
  distributeSelection(mode: CanvasDistributeMode): Promise<void>;
  selectAll(): void;
  zoomIn(): void;
  zoomOut(): void;
  setZoom(zoom: number): void;
  reveal(nodeIds: readonly string[], mode: "ensure-visible" | "focus"): void;
  navigateViewport(viewport: CanvasViewport): void;
  setViewport(viewport: CanvasViewport): void;
  /** Holds camera settlement and enables pan-grade GPU compositing for external navigators (e.g. minimap). */
  beginViewportGesture(): () => void;
  /** Updates the live camera during an active external viewport gesture without settling or releasing holds. */
  panViewport(viewport: CanvasViewport): void;
  setRelationColor(relationId: string, color: CanvasRelationColor): void;
  setNodeAppearance(nodeId: string, patch: Partial<CanvasNodeAppearance>): void;
  fitNodeContentHeight(nodeId: string, measurement: CanvasContentHeightMeasurement): void;
  flushContentHeightFitting(): boolean;
  setContentHeightFittingPaused(paused: boolean): void;
  getViewport(): CanvasViewport;
  getDocument(): CanvasDocumentV1;
  observeDocument(observer: (document: CanvasDocumentV1) => void): () => void;
  adoptDocument(document: CanvasDocumentV1): void;
  zoomToFit(): void;
  zoomToSelection(): void;
  clearSelection(): void;
  captureSceneViewport(): Promise<Blob>;
  captureCanvasOverview(): Promise<Blob>;
  getSelectionSnapshot(): CanvasSelectionSnapshot;
  getSelectionBounds(): CanvasRect | undefined;
  selectNodes(nodeIds: readonly string[]): void;
  selectStructureNodes(structureNodeIds: readonly string[]): void;
  screenToCanvasPoint(point: CanvasPoint): CanvasPoint;
  /** The canvas point under a viewport point, or nothing when something else is on top there. */
  canvasPointAt(point: CanvasPoint): CanvasPoint | undefined;
  canvasToViewportPoint(point: CanvasPoint): CanvasPoint;
  /** The canvas point at the centre of what the person can currently see. */
  visibleCenter(): CanvasPoint;
}
