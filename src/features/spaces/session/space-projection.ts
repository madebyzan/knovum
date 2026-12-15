import { z } from "zod";

import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import type { SpaceSessionProjectionOutcome } from "../../../shared/contracts/generated/spaces/SpaceSessionProjectionOutcome";
import type { CanvasViewport } from "../canvas/core/contracts/canvas-editor-port";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import type { SpaceRelation } from "../model/relations/relation";
import { relationSchema, toSpaceRelation } from "../model/relations/schema/relation";
import type { SpaceScene } from "../model/scenes/scene";
import { sceneSchema } from "../model/scenes/schema/scene";
import { parseSpaceEditSnapshot, type SpaceEditSnapshot } from "../model/structure/schema/edit-snapshot";
import { parseSpaceNodes } from "../structure/nodes/node-operations";

const sessionSceneSchema = sceneSchema.extend({ thumbnailPath: z.string().nullable() });

/** What a Space session shows: its nodes, scenes, relations, edit snapshot, camera view, and revision. */
export interface SpaceSessionContent {
  nodes: SpaceCanvasNode[];
  scenes: SpaceScene[];
  relations: SpaceRelation[];
  editSnapshot: SpaceEditSnapshot;
  canvasViewState?: CanvasViewport | null | undefined;
  sessionRevision?: string | undefined;
}

export function loadSpaceSessionProjection(spaceId: string): Promise<SpaceSessionContent>;
export function loadSpaceSessionProjection(
  spaceId: string,
  knownRevision: string | undefined,
): Promise<SpaceSessionContent | undefined>;
export async function loadSpaceSessionProjection(
  spaceId: string,
  knownRevision?: string,
): Promise<SpaceSessionContent | undefined> {
  const outcome = await invokeCommand<SpaceSessionProjectionOutcome>(
    "plugin:spaces|load_space_session_projection",
    knownRevision ? { spaceId, knownRevision } : { spaceId },
  );
  if (outcome.status === "unchanged") return undefined;
  const record = outcome.projection;
  return {
    nodes: parseSpaceNodes(record.nodes),
    scenes: record.scenes.map((scene) => sessionSceneSchema.parse(scene)),
    relations: record.relations.map((relation) => toSpaceRelation(relationSchema.parse(relation))),
    editSnapshot: parseSpaceEditSnapshot(record.editSnapshot),
    canvasViewState: record.canvasViewState,
    sessionRevision: record.sessionRevision,
  };
}
