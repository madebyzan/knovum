import { createIpcChannel } from "../../../foundation/ipc/channel";
import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import type { JsonCanvasImportReceipt } from "../../../shared/contracts/generated/spaces/JsonCanvasImportReceipt";
import { invokeConfirmedMutation } from "../structure/confirmed-mutation";

interface CanvasJsonImportInput {
  spaceId: string;
  sourcePath: string;
  mutationId: string;
  baseRevision: number;
  noteTitle: string;
  sectionTitle: string;
}

interface JsonCanvasImportProgress {
  stage: string;
  bytesCopied: number;
  totalBytes?: number;
}

export function importJsonCanvas(
  input: CanvasJsonImportInput,
  onProgress: (progress: JsonCanvasImportProgress) => void,
) {
  const channel = createIpcChannel<JsonCanvasImportProgress>(onProgress);
  return invokeConfirmedMutation<JsonCanvasImportReceipt>(
    "plugin:spaces|import_json_canvas_file",
    { request: input, onProgress: channel },
    input.mutationId,
  );
}

export function cancelJsonCanvasImport(mutationId: string) {
  return invokeCommand<void>("plugin:spaces|cancel_json_canvas_import", { mutationId });
}
