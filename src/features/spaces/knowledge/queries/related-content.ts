import type { z } from "zod";

import { invokeCommand } from "../../../../foundation/ipc/invoke-command";
import { relatedContentResponseSchema } from "../../model/knowledge/schema/related-content";

export async function listRelatedContent(spaceId: string, nodeId: string) {
  const value = await invokeCommand<z.infer<typeof relatedContentResponseSchema>>(
    "plugin:spaces|list_related_content",
    { spaceId, nodeId },
  );
  return relatedContentResponseSchema.parse(value);
}
