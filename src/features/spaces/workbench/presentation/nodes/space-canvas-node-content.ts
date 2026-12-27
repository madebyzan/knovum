import type { CanvasNodePresentationContext } from "../../../canvas/core/preview-policy";
import { extractKnowledgeObjectContent } from "../../../model/knowledge/object-presentation";
import { describeSpaceNode } from "../../../model/nodes/node-description";
import type { SpaceKnowledgeObjectPayload, SpaceNodePayload } from "../../../model/nodes/node-payload";
import { projectPreviewItems } from "./canvas-preview-budget";

function formatKnowledgeObjectPreview(data: SpaceKnowledgeObjectPayload): string[] {
  const { primaryText, secondarySummary } = extractKnowledgeObjectContent(data);
  return [primaryText, secondarySummary].filter((value): value is string => Boolean(value));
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
