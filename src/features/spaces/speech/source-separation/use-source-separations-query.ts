import { useQuery } from "@tanstack/vue-query";
import { computed, toValue, type MaybeRefOrGetter } from "vue";

import { resourcePublicationQueryKey } from "../../../../foundation/runs/resource-publication-query";
import type { SpeechMediaSource } from "../../../../shared/contracts/generated/spaces/SpeechMediaSource";
import { listSourceSeparations } from "./source-separation-ipc";

export function useSourceSeparationsQuery(
  spaceId: MaybeRefOrGetter<string>,
  source: MaybeRefOrGetter<SpeechMediaSource>,
) {
  return useQuery({
    queryKey: computed(() => [
      ...resourcePublicationQueryKey(toValue(spaceId)),
      "source-separations",
      toValue(source),
    ]),
    queryFn: () => listSourceSeparations(toValue(spaceId), toValue(source)),
  });
}
