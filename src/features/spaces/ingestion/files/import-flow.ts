import { chooseSpaceSourcePath } from "../../assets/asset-operations";
import { importJsonCanvasPath, isJsonCanvasPath } from "../../canvas-exchange/transfer";
import { useSpaceStore } from "../../session/space-store";
import { spaceImportContext } from "./import-context";
import type { SpaceImportSessionLabels } from "./import-contract";
import { importSpaceSource } from "./import-session";

export interface SpaceImportPlacement {
  /** Where the imported resource stands; the next free spot on the canvas when omitted. */
  position?: { x: number; y: number };
  /** Whether the camera brings it into view; off when it lands beside what the person is working on. */
  reveal?: boolean;
}

export interface SpacePickerImportOptions {
  /** Import a picked `.canvas` file as canvas content (at its stored coordinates) instead of as a resource. */
  allowJsonCanvas?: boolean;
}

export async function importSpaceFromPicker(
  labels: SpaceImportSessionLabels,
  placement: SpaceImportPlacement = {},
  options: SpacePickerImportOptions = {},
) {
  const store = useSpaceStore();
  const source = await chooseSpaceSourcePath();
  if (!source) return [];
  const spaceId = store.activeSpaceId;
  if (!spaceId) throw new Error("A Space must be active to import files");
  if (options.allowJsonCanvas && isJsonCanvasPath(source)) return importPickedJsonCanvas(spaceId, source);
  return importSpaceSource({
    context: spaceImportContext(),
    spaceId,
    source,
    position: placement.position ?? store.nextInsertionPoint(),
    labels,
    ...(placement.reveal === undefined ? {} : { reveal: placement.reveal }),
  });
}

async function importPickedJsonCanvas(spaceId: string, source: string) {
  const importedIds = new Set(await importJsonCanvasPath(spaceId, source));
  return useSpaceStore().nodes.filter(({ id }) => importedIds.has(id));
}
