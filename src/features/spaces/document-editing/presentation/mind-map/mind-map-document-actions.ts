import { safeExportFileName } from "../../../assets/export/naming";
import { saveSpaceTextFile } from "../../../assets/export/text";
import { serializeMarkdownMindMap } from "../../../model/mind-map/markdown-mind-map-parser";
import type { MindMapBranch, MindMapLayoutGeometry } from "../../../model/mind-map/mind-map-document";
import { serializeMindMapToSvg } from "../../../model/mind-map/mind-map-svg-export";
import type { useSpaceStore } from "../../../session/space-store";

type SpaceStore = ReturnType<typeof useSpaceStore>;

/** Extracts a single selected branch as one clean Markdown card linked to the source document. */
export async function extractMindMapBranchToCanvas(
  store: SpaceStore,
  sourceNodeId: string,
  branch: MindMapBranch,
): Promise<boolean> {
  const sourceNode = store.nodeById.get(sourceNodeId);
  const position = sourceNode
    ? { x: Math.round(sourceNode.initialPosition.x + 360), y: Math.round(sourceNode.initialPosition.y) }
    : { x: 180, y: 140 };
  const markdown = serializeMarkdownMindMap({ title: branch.title, preamble: "", branches: [branch] });
  const created = await store.addContent(
    { kind: "markdown", title: branch.title, text: markdown },
    position,
    { reveal: false },
  );
  const createdNode = created[0];
  if (!createdNode) return false;
  await store.createRelation(sourceNodeId, createdNode.id, "derives-from");
  return true;
}

export function exportMindMapToSvgFile(title: string, geometry: MindMapLayoutGeometry): Promise<boolean> {
  return saveSpaceTextFile({
    defaultPath: `${safeExportFileName(title) || "mind-map"}.svg`,
    filters: [{ name: "SVG", extensions: ["svg"] }],
    text: serializeMindMapToSvg(geometry),
  });
}
