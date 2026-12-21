import { toSVGString, type ColorScheme, type RenderResult } from "@markmap/render";

import { safeExportFileName } from "../../../assets/export/naming";
import { saveSpaceTextFile } from "../../../assets/export/text";
import type { useSpaceStore } from "../../../session/space-store";

type SpaceStore = ReturnType<typeof useSpaceStore>;

/** Extracts one selected Markmap branch as a single Markdown card linked to the source document. */
export async function extractMarkmapBranchToCanvas(
  store: SpaceStore,
  sourceNodeId: string,
  branch: { readonly title: string; readonly markdown: string },
): Promise<boolean> {
  const sourceNode = store.nodeById.get(sourceNodeId);
  const position = sourceNode
    ? { x: Math.round(sourceNode.initialPosition.x + 360), y: Math.round(sourceNode.initialPosition.y) }
    : { x: 180, y: 140 };
  const created = await store.addContent(
    { kind: "markdown", title: branch.title, text: branch.markdown },
    position,
    { reveal: false },
  );
  const createdNode = created[0];
  if (!createdNode) return false;
  await store.createRelation(sourceNodeId, createdNode.id, "derives-from");
  return true;
}

export function exportMarkmapToSvgFile(
  title: string,
  result: RenderResult,
  colorScheme: ColorScheme,
): Promise<boolean> {
  return saveSpaceTextFile({
    defaultPath: `${safeExportFileName(title) || "mind-map"}.svg`,
    filters: [{ name: "SVG", extensions: ["svg"] }],
    text: toSVGString(result, { padding: 36, background: true, colorScheme }),
  });
}
