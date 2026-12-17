import type { CanvasPoint } from "../../core/contracts/canvas-editor-port";
import {
  connectorAnchor,
  nearestConnectorTarget,
  type CanvasConnectorSide,
} from "../scene/connector-geometry";
import { targetsWithin, topmostTargetAt, type ConnectorTargetIndex } from "./connector-target-index";

export interface CanvasConnectorDraft {
  sourceNodeId: string;
  sourceSide: CanvasConnectorSide;
  from: CanvasPoint;
  to: CanvasPoint;
  target?: CanvasConnectorTarget;
}

export interface CanvasConnectorTarget {
  nodeId: string;
  side: CanvasConnectorSide;
  anchor: CanvasPoint;
}

export interface CanvasConnectorCommit {
  sourceNodeId: string;
  sourceSide: CanvasConnectorSide;
  sourceEnd: "none";
  targetNodeId: string;
  targetSide: CanvasConnectorSide;
  targetEnd: "arrow";
}

export class ConnectorGestureController {
  private current: CanvasConnectorDraft | undefined;

  constructor(
    private readonly targets: () => ConnectorTargetIndex,
    private readonly changed: (draft?: CanvasConnectorDraft) => void,
    private readonly zoom: () => number = () => 1,
  ) {}

  begin(nodeId: string, side: CanvasConnectorSide) {
    const source = this.targets().targetByNodeId.get(nodeId);
    if (!source) return;
    const from = connectorAnchor(source.frame, side);
    this.current = { sourceNodeId: nodeId, sourceSide: side, from, to: from };
    this.changed(this.current);
  }

  move(point: CanvasPoint) {
    if (!this.current) return false;
    const target = this.stabilizeTarget(this.resolveTarget(point));
    this.current = {
      sourceNodeId: this.current.sourceNodeId,
      sourceSide: this.current.sourceSide,
      from: this.current.from,
      to: target?.anchor ?? point,
      ...(target ? { target } : {}),
    };
    this.changed(this.current);
    return true;
  }

  finish(point: CanvasPoint): CanvasConnectorCommit | undefined {
    const draft = this.current;
    const target = draft?.target ?? this.resolveTarget(point);
    this.current = undefined;
    this.changed();
    if (!draft) return undefined;
    if (!target) return undefined;
    return {
      sourceNodeId: draft.sourceNodeId,
      sourceSide: draft.sourceSide,
      sourceEnd: "none" as const,
      targetNodeId: target.nodeId,
      targetSide: target.side,
      targetEnd: "arrow" as const,
    };
  }

  cancel() {
    if (!this.current) return;
    this.current = undefined;
    this.changed();
  }

  get active() {
    return this.current !== undefined;
  }

  private stabilizeTarget(next: CanvasConnectorTarget | undefined): CanvasConnectorTarget | undefined {
    const prev = this.current?.target;
    if (
      prev &&
      next &&
      prev.nodeId === next.nodeId &&
      prev.side === next.side &&
      prev.anchor.x === next.anchor.x &&
      prev.anchor.y === next.anchor.y
    ) {
      return prev;
    }
    return next;
  }

  private resolveTarget(point: CanvasPoint): CanvasConnectorTarget | undefined {
    if (!this.current) return undefined;
    const index = this.targets();
    const sourceNodeId = this.current.sourceNodeId;
    const covering = topmostTargetAt(index, point, sourceNodeId);
    if (covering) return nearestConnectorTarget([covering], point, Number.POSITIVE_INFINITY);
    const zoom = this.zoom();
    const enterRadius = 18 / zoom;
    const exitRadius = 24 / zoom;
    const prev = this.current.target;
    const radius = prev ? exitRadius : enterRadius;
    const candidates = targetsWithin(index, point, radius, sourceNodeId);
    const direct = nearestConnectorTarget(
      targetsWithin(index, point, enterRadius, sourceNodeId),
      point,
      enterRadius,
    );
    if (direct) return direct;
    if (!prev) return undefined;
    const retained = candidates.find((candidate) => candidate.nodeId === prev.nodeId);
    return retained ? nearestConnectorTarget([retained], point, exitRadius) : undefined;
  }
}
