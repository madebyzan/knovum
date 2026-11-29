import { computed, shallowRef, watch } from "vue";

import { fetchModelSpec } from "../../../../../foundation/ai/providers";
import { useAiSettingsStore } from "../../../../../foundation/ai/ai-settings-store";
import type { ModelSpec } from "../../../../../shared/contracts/generated/ModelSpec";
import type { TaskTarget } from "../../../../../shared/contracts/generated/TaskTarget";
import type { VideoInputMode } from "../../../../../shared/contracts/generated/VideoInputMode";
import type { VideoModelSpec } from "../../../../../shared/contracts/generated/VideoModelSpec";
import type { GeneratorKind } from "../generator-kinds";

export function useGeneratorModelSpec(
  kind: () => GeneratorKind,
  target: () => TaskTarget | undefined,
) {
  const settings = useAiSettingsStore();
  const videoSpec = shallowRef<VideoModelSpec | null>(null);
  const loading = shallowRef(false);
  const unavailable = shallowRef(false);
  const identity = computed(() => {
    const selected = target();
    if (!selected || selected.type !== "model") return null;
    const connection = settings.settings.connections.find(
      (candidate) => candidate.id === selected.connectionId,
    );
    const model = connection?.models.find((candidate) => candidate.id === selected.modelId);
    return connection && model ? { provider: connection.provider, model: model.model } : null;
  });
  const selection = computed(() => ({ kind: kind(), identity: identity.value }));
  const inputModes = computed<readonly VideoInputMode[]>(() => {
    if (kind() !== "video") return [];
    if (target()?.type === "agent") return ["text-to-video"];
    return videoSpec.value?.inputModes ?? [];
  });

  watch(
    selection,
    async ({ kind: currentKind, identity: selected }, _previous, onCleanup) => {
      let active = true;
      onCleanup(() => {
        active = false;
      });
      videoSpec.value = null;
      unavailable.value = false;
      if (currentKind !== "video" || !selected) {
        loading.value = false;
        unavailable.value = currentKind === "video" && target()?.type === "model";
        return;
      }
      loading.value = true;
      try {
        const spec: ModelSpec = await fetchModelSpec(selected.provider, selected.model);
        if (active) {
          videoSpec.value = spec.video;
          unavailable.value = spec.video === null;
        }
      } catch {
        if (active) unavailable.value = true;
      } finally {
        if (active) loading.value = false;
      }
    },
    { immediate: true },
  );
  return { videoSpec, inputModes, loading, unavailable };
}
