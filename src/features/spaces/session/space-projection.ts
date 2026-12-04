import { z } from "zod";

import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import type { SpaceSessionProjection } from "../../../shared/contracts/generated/spaces/SpaceSessionProjection";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import type { SpaceRelation } from "../model/relations/relation";
import { relationSchema, toSpaceRelation } from "../model/relations/schema/relation";
import type { SpaceScene } from "../model/scenes/scene";
import { sceneSchema } from "../model/scenes/schema/scene";
import { parseSpaceEditSnapshot, type SpaceEditSnapshot } from "../model/structure/schema/edit-snapshot";
import { parseSpaceNodes } from "../structure/nodes/node-operations";

const sessionSceneSchema = sceneSchema.extend({ thumbnailPath: z.string().nullable() });

/** What a Space session shows: its nodes, scenes and relations at one edit revision. */
export interface SpaceSessionContent {
  nodes: SpaceCanvasNode[];
  scenes: SpaceScene[];
  relations: SpaceRelation[];
  editSnapshot: SpaceEditSnapshot;
}

export async function loadSpaceSessionProjection(spaceId: string): Promise<SpaceSessionContent> {
  const record = await invokeCommand<SpaceSessionProjection>("plugin:spaces|load_space_session_projection", {
    spaceId,
  });
  return {
    nodes: parseSpaceNodes(record.nodes),
    scenes: record.scenes.map((scene) => sessionSceneSchema.parse(scene)),
    relations: record.relations.map((relation) => toSpaceRelation(relationSchema.parse(relation))),
    editSnapshot: parseSpaceEditSnapshot(record.editSnapshot),
  };
}
