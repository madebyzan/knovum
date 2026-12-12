import { useQuery } from "@tanstack/vue-query";
import { computed, toValue, type MaybeRefOrGetter } from "vue";

import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import type { SpaceImagePayload } from "../../model/nodes/node-payload";
import { isDerivationComparable, prepareDerivationComparison } from "./comparison-commands";

/**
 * Whether a derived picture lays over the input it was made from, and — once the comparison is
 * opened — that input. Both answers are the backend's alone: it knows the transform that made the
 * output and whether the file it read still exists. The node bar mounts on selection, so each
 * selection asks again.
 */
export function useDerivationComparison(
  node: MaybeRefOrGetter<SpaceCanvasNode<SpaceImagePayload>>,
  open: MaybeRefOrGetter<boolean>,
) {
  const key = computed(() => {
    const currentNode = toValue(node);
    return ["spaces", currentNode.id, "derivation-comparison", currentNode.data.sourceRevision];
  });
  const comparable = useQuery(
    computed(() => {
      const currentNode = toValue(node);
      return {
        queryKey: key.value,
        queryFn: () => isDerivationComparable(currentNode.id),
        enabled: Boolean(currentNode.data.sourceRevision),
      };
    }),
  );
  const input = useQuery(
    computed(() => {
      const currentNode = toValue(node);
      return {
        queryKey: [...key.value, "input"],
        queryFn: () => prepareDerivationComparison(currentNode.id),
        enabled: toValue(open) && comparable.data.value === true,
        retry: false,
      };
    }),
  );
  return {
    available: computed(() => comparable.data.value === true),
    input: computed(() => input.data.value),
    error: computed(() => input.error.value),
  };
}
