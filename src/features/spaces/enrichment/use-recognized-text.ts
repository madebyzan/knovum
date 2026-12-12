import { queryOptions, useQuery } from "@tanstack/vue-query";
import { computed, toValue, type MaybeRefOrGetter } from "vue";

import { invokeCommand } from "../../../foundation/ipc/invoke-command";
import type { RecognizedTextReading } from "../../../shared/contracts/generated/spaces/RecognizedTextReading";

/**
 * What local recognition read from a node's pictures, one reading per picture. The text lives in the
 * node's passages; `revision` is the node's `textRecognition` record, so a new reading is fetched
 * exactly when recognition publishes one and never before it has.
 */
export function useRecognizedText(
  spaceId: MaybeRefOrGetter<string | null | undefined>,
  nodeId: MaybeRefOrGetter<string>,
  revision: MaybeRefOrGetter<string | undefined>,
) {
  const query = useQuery(
    computed(() => {
      const currentSpaceId = toValue(spaceId);
      const currentNodeId = toValue(nodeId);
      const currentRevision = toValue(revision);
      return queryOptions({
        queryKey: ["spaces", "recognized-text", currentSpaceId, currentNodeId, currentRevision] as const,
        queryFn: () =>
          invokeCommand<RecognizedTextReading[]>("plugin:spaces|list_recognized_text_readings", {
            request: { spaceId: currentSpaceId, nodeId: currentNodeId },
          }),
        enabled: Boolean(currentSpaceId && currentRevision),
        staleTime: Infinity,
      });
    }),
  );
  /** The text read from one picture: a document resource by its id, the shown picture by `null`. */
  return (resourceId: string | null) =>
    query.data.value?.find((reading) => reading.resourceId === resourceId)?.text;
}
