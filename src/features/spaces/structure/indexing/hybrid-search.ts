import { logDesktopError } from "../../../../foundation/desktop/logger";
import { formatErrorDiagnostic } from "../../../../foundation/errors/error-format";
import { invokeCommand } from "../../../../foundation/ipc/invoke-command";
import {
  knowledgeSearchResponseSchema,
  type KnowledgeSearchResponse,
} from "../../model/knowledge/schema/search-response";

interface HybridSearchOptions {
  nodeIds?: readonly string[];
  semantic?: boolean;
  signal?: AbortSignal;
}

export async function searchSpaceKnowledgeHybrid(
  spaceId: string | null,
  query: string,
  { nodeIds, semantic = false, signal }: HybridSearchOptions = {},
): Promise<KnowledgeSearchResponse> {
  signal?.throwIfAborted();
  const jobId = crypto.randomUUID();
  const cancel = () => {
    void invokeCommand<void>("plugin:spaces|cancel_knowledge_search", { jobId }).catch((error) => {
      void logDesktopError(`Knowledge search cancellation failed: ${formatErrorDiagnostic(error)}`);
    });
  };
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    const source = await invokeCommand<KnowledgeSearchResponse>("plugin:spaces|search_knowledge_hybrid", {
      jobId,
      request: {
        spaceId,
        query,
        semantic,
        nodeIds: nodeIds === undefined ? null : [...nodeIds],
      },
    });
    signal?.throwIfAborted();
    return knowledgeSearchResponseSchema.parse(source);
  } finally {
    signal?.removeEventListener("abort", cancel);
  }
}
