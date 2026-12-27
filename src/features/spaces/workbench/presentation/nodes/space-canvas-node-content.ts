import type { CanvasNodePresentationContext } from "../../../canvas/core/preview-policy";
import { SYSTEM_OBJECT_TYPES, systemKnowledgeObjectKind } from "../../../model/knowledge/object-types";
import { describeSpaceNode } from "../../../model/nodes/node-description";
import type { SpaceKnowledgeObjectPayload, SpaceNodePayload } from "../../../model/nodes/node-payload";
import { projectPreviewItems } from "./canvas-preview-budget";

function formatKnowledgeObjectPreview(data: SpaceKnowledgeObjectPayload): string[] {
  const summary = data.summary?.trim();
  const systemKind = systemKnowledgeObjectKind(data.objectTypeId);
  const primaryKey = systemKind ? SYSTEM_OBJECT_TYPES[systemKind].primaryField : undefined;
  const primaryRaw = primaryKey ? data.properties[primaryKey] : undefined;
  const primaryText = typeof primaryRaw === "string" ? primaryRaw.trim() : "";

  if (summary && primaryText && primaryText !== summary) {
    return [summary, primaryText];
  }
  if (summary) return [summary];
  if (primaryText) return [primaryText];

  return Object.values(data.properties)
    .filter((value): value is string | number | boolean =>
      ["string", "number", "boolean"].includes(typeof value),
    )
    .map((value) => String(value).trim())
    .filter(Boolean);
}

export function spaceNodePreviewText(
  data: SpaceNodePayload,
  context: CanvasNodePresentationContext,
): string | undefined {
  switch (data.kind) {
    case "object":
      return projectPreviewItems(formatKnowledgeObjectPreview(data), context).join("\n\n");
    case "code":
      return projectPreviewItems((data.previewText ?? data.fileName).split(/\r?\n/u), context).join("\n");
    default:
      return describeSpaceNode(data);
  }
}
