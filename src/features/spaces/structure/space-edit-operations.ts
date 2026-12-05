import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import type { ExecuteSpaceEditRequest } from "../../../shared/contracts/generated/spaces/ExecuteSpaceEditRequest";
import type { SpaceEditHistoryReceipt } from "../../../shared/contracts/generated/spaces/SpaceEditHistoryReceipt";
import type { SpaceEditHistoryRequest } from "../../../shared/contracts/generated/spaces/SpaceEditHistoryRequest";
import type { SpaceEditorResource } from "../../../shared/contracts/generated/spaces/SpaceEditorResource";
import type { SpaceEditReceipt } from "../../../shared/contracts/generated/spaces/SpaceEditReceipt";
import { parseSpaceEditSnapshot, type SpaceEditSnapshot } from "../model/structure/schema/edit-snapshot";
import { invokeConfirmedMutation } from "./confirmed-mutation";

/** Typed IPC boundary. Rust owns revision checks, mutations and committed snapshots. */
export const spaceEditOperations = {
  async load(spaceId: string): Promise<SpaceEditSnapshot> {
    const snapshot = await invokeCommand<SpaceEditSnapshot>("plugin:spaces|load_space_edit_snapshot", {
      spaceId,
    });
    return parseSpaceEditSnapshot(snapshot);
  },
  execute(
    request: ExecuteSpaceEditRequest,
    editorResources: readonly SpaceEditorResource[],
  ): Promise<SpaceEditReceipt> {
    return invokeConfirmedMutation<SpaceEditReceipt>(
      "plugin:spaces|execute_space_edit",
      { request, editorResources },
      request.mutationId,
    );
  },
  undo(
    spaceId: string,
    expectedEditRevision: number,
    editorResources: readonly SpaceEditorResource[],
  ): Promise<SpaceEditHistoryReceipt> {
    const request: SpaceEditHistoryRequest = { spaceId, expectedEditRevision };
    return invokeCommand<SpaceEditHistoryReceipt>("plugin:spaces|undo_space_edit", {
      request,
      editorResources,
    });
  },
  redo(
    spaceId: string,
    expectedEditRevision: number,
    editorResources: readonly SpaceEditorResource[],
  ): Promise<SpaceEditHistoryReceipt> {
    const request: SpaceEditHistoryRequest = { spaceId, expectedEditRevision };
    return invokeCommand<SpaceEditHistoryReceipt>("plugin:spaces|redo_space_edit", {
      request,
      editorResources,
    });
  },
};
