import type { SpaceEditSnapshot } from "../../../model/structure/schema/edit-snapshot";
import { createStructureIndex } from "../../../model/structure/structure-index";
import { worldTransformFor } from "../../../model/structure/world-transform";
import { CANVAS_REFERENCE_ZOOM } from "../canvas-zoom";
import type { CanvasViewport } from "../contracts/canvas-editor-port";
import type { CanvasDocumentV1, CanvasNodeLayoutV1 } from "../schema/document";

const DEFAULT_VIEWPORT: CanvasViewport = { x: 0, y: 0, zoom: CANVAS_REFERENCE_ZOOM };
const DEFAULT_VIEWPORT_REACH = { minX: -200, maxX: 1400, minY: -200, maxY: 900 } as const;

interface ProjectedStructureContent {
  nodes: CanvasNodeLayoutV1[];
  relationStyles?: CanvasDocumentV1["relationStyles"];
  defaultViewport: CanvasViewport;
}

/**
 * Pure WeakMap cache keyed by immutable `SpaceEditSnapshot` identity.
 * Retained Spaces preserve their `editSnapshot` object across tab switches, so returning to a
 * visited Space skips `createStructureIndex`, tree traversal, and world-transform projection in O(1).
 */
const projectedContentCache = new WeakMap<SpaceEditSnapshot, ProjectedStructureContent>();

function resolveDefaultViewport(nodes: readonly CanvasNodeLayoutV1[]): CanvasViewport {
  if (nodes.length === 0) return DEFAULT_VIEWPORT;
  for (const { frame } of nodes) {
    if (
      frame.x <= DEFAULT_VIEWPORT_REACH.maxX &&
      frame.x + frame.width >= DEFAULT_VIEWPORT_REACH.minX &&
      frame.y <= DEFAULT_VIEWPORT_REACH.maxY &&
      frame.y + frame.height >= DEFAULT_VIEWPORT_REACH.minY
    ) {
      return DEFAULT_VIEWPORT;
    }
  }
  const anchor = nodes[0]!.frame;
  return {
    x: Math.round(160 - anchor.x * CANVAS_REFERENCE_ZOOM),
    y: Math.round(120 - anchor.y * CANVAS_REFERENCE_ZOOM),
    zoom: CANVAS_REFERENCE_ZOOM,
  };
}

function projectStructureContent(snapshot: SpaceEditSnapshot): ProjectedStructureContent {
  const cached = projectedContentCache.get(snapshot);
  if (cached) return cached;

  const index = createStructureIndex(snapshot.structure);
  const layoutByStructureNodeId = new Map(snapshot.layouts.map((layout) => [layout.structureNodeId, layout]));
  const orderedContentIds: string[] = [];

  function walk(parentId: string | null) {
    for (const structureNode of index.childrenByParent.get(parentId) ?? []) {
      if (structureNode.kind === "content") {
        orderedContentIds.push(structureNode.id);
        continue;
      }
      walk(structureNode.id);
    }
  }
  walk(null);

  const nodes = orderedContentIds.map((structureNodeId, zIndex) => {
    const structureNode = index.structureById.get(structureNodeId);
    const layout = layoutByStructureNodeId.get(structureNodeId);
    if (structureNode?.kind !== "content" || layout?.kind !== "content")
      throw new Error(`Content structure is incomplete: ${structureNodeId}`);
    const world = worldTransformFor(structureNodeId, index, layoutByStructureNodeId);
    return Object.assign(
      {},
      {
        nodeId: structureNode.nodeId,
        frame: {
          x: world.x,
          y: world.y,
          width: layout.size.width * world.scale,
          height: layout.size.height * world.scale,
          rotation: world.rotation,
        },
        sizingMode: layout.sizingMode,
        zIndex,
      },
      layout.appearance ? { appearance: layout.appearance } : {},
      layout.fileSubpath ? { fileSubpath: layout.fileSubpath } : {},
    );
  });

  const projected: ProjectedStructureContent = {
    nodes,
    ...(snapshot.relationStyles.length ? { relationStyles: snapshot.relationStyles } : {}),
    defaultViewport: resolveDefaultViewport(nodes),
  };
  projectedContentCache.set(snapshot, projected);
  return projected;
}

/** Konva adapter document projected from committed Structure/Layout; never persisted. */
export function projectStructureCanvasDocument(
  snapshot: SpaceEditSnapshot,
  viewport?: CanvasViewport,
): CanvasDocumentV1 {
  const projected = projectStructureContent(snapshot);
  return {
    version: 1,
    viewport: { ...(viewport ?? projected.defaultViewport) },
    nodes: projected.nodes,
    ...(projected.relationStyles ? { relationStyles: projected.relationStyles } : {}),
  };
}
