import type { SpaceEditorResource } from "../../../shared/contracts/generated/spaces/SpaceEditorResource";
import type { TransferSelectionRequest } from "../../../shared/contracts/generated/spaces/TransferSelectionRequest";
import type { TransferSelectionResponse } from "../../../shared/contracts/generated/spaces/TransferSelectionResponse";
import { invokeConfirmedMutation } from "./confirmed-mutation";

export function moveStructureSelectionBetweenSpaces(
  request: TransferSelectionRequest,
  editorResources: readonly SpaceEditorResource[],
): Promise<TransferSelectionResponse> {
  return invokeConfirmedMutation<TransferSelectionResponse>(
    "plugin:spaces|move_structure_selection",
    { request, editorResources },
    request.mutationId,
  );
}
