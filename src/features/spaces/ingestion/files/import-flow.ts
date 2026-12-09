import { chooseSpaceSourcePath } from "../../assets/asset-operations";
import { importJsonCanvasPath, isJsonCanvasPath } from "../../canvas-exchange/transfer";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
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

export type SpacePickerImport = (
  labels: SpaceImportSessionLabels,
  placement?: SpaceImportPlacement,
) => Promise<SpaceCanvasNode[]>;

export const importSpaceFromPicker: SpacePickerImport = async (labels, placement) => {
  const source = await chooseSpaceSourcePath();
  return source ? importSpacePath(source, labels, placement) : [];
};

/** Like {@link importSpaceFromPicker}, but a picked JSON Canvas file becomes canvas content instead of a resource. */
export const importFileFromPicker: SpacePickerImport = async (labels, placement) => {
  const source = await chooseSpaceSourcePath();
  if (!source) return [];
  if (!isJsonCanvasPath(source)) return importSpacePath(source, labels, placement);
  await importJsonCanvasPath(source);
  return [];
};

async function importSpacePath(
  source: string,
  labels: SpaceImportSessionLabels,
  placement: SpaceImportPlacement = {},
) {
  const store = useSpaceStore();
  const spaceId = store.activeSpaceId;
  if (!spaceId) throw new Error("A Space must be active to import files");
  return importSpaceSource({
    context: spaceImportContext(),
    spaceId,
    source,
    position: placement.position ?? store.nextInsertionPoint(),
    labels,
    ...(placement.reveal === undefined ? {} : { reveal: placement.reveal }),
  });
}
