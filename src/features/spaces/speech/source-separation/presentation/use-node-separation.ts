import { computed, toValue, watch, type MaybeRefOrGetter } from "vue";

import { admitAiRequirements } from "../../../../../foundation/ai/ai-readiness-admission";
import type { LocalModelId } from "../../../../../shared/contracts/generated/ai/LocalModelId";
import type { SpaceCanvasNode } from "../../../model/nodes/canvas-node";
import { useSpaceStore } from "../../../session/space-store";
import { useSpeechMediaSources } from "../../shared/use-speech-media-sources";
import { useSourceSeparation } from "../use-source-separation";

/** The longest media source separation accepts (`speech_wire::SEPARATION_MAX_DURATION_MS`). */
const SEPARATION_MAX_DURATION_MS = 6 * 60 * 60 * 1000;

export function useNodeSeparation(node: MaybeRefOrGetter<SpaceCanvasNode | undefined>) {
  const store = useSpaceStore();
  const { videos, backgrounds } = useSpeechMediaSources();
  const separation = useSourceSeparation();
  const source = computed(
    () => [...videos.value, ...backgrounds.value].find(({ id }) => id === toValue(node)?.id)?.source,
  );
  const unavailableReason = computed(() => {
    if (!store.activeSpaceId || !source.value) return "spaces.speech.separation.sourceUnavailable";
    if (source.value.durationMs > SEPARATION_MAX_DURATION_MS) return "spaces.speech.separation.tooLong";
    return undefined;
  });
  watch(
    [
      () => store.activeSpaceId,
      () => toValue(node)?.id,
      () => source.value?.assetPath,
      () => source.value?.sourceRevision,
      () => source.value?.durationMs,
    ],
    () => {
      const currentNode = toValue(node);
      if (store.activeSpaceId && currentNode && source.value)
        void separation.restore(store.activeSpaceId, currentNode.id, source.value);
      else separation.reset();
    },
    { immediate: true },
  );
  async function startSeparation(model?: LocalModelId) {
    const currentNode = toValue(node);
    if (unavailableReason.value || !store.activeSpaceId || !currentNode || !source.value) return;
    const [spaceId, nodeId, media] = [store.activeSpaceId, currentNode.id, source.value];
    if (await admitAiRequirements([{ kind: "localCapability", capability: "speechSeparation" }]))
      await separation.start(spaceId, nodeId, media, model);
  }
  return { separation, unavailableReason, startSeparation };
}
