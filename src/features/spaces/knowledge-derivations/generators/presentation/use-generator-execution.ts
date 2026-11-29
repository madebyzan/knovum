import { computed } from "vue";

import type { CanvasGenerator } from "../canvas-generator";
import type { TaskTarget } from "../../../../../shared/contracts/generated/TaskTarget";
import type { GeneratorKind } from "../generator-kinds";
import { useGeneratorModelSpec } from "./use-generator-model-spec";
import { useGeneratorReadiness } from "./use-generator-readiness";
import { useReferenceReadings } from "./use-reference-readings";

export function useGeneratorExecution(
  generator: () => CanvasGenerator,
  target: () => TaskTarget | undefined,
  prompt: () => string,
) {
  const references = useReferenceReadings(generator);
  const kind = computed<GeneratorKind>(() => generator().kind);
  const model = useGeneratorModelSpec(() => kind.value, target);
  const readiness = useGeneratorReadiness({
    generator: computed(generator),
    kind,
    target: computed(target),
    prompt: computed(prompt),
    references: computed(() => references.references.value),
    sourcesReady: computed(() => references.sources.value !== undefined),
    preparing: references.preparing,
    unreadable: references.unreadable,
    imageInputModes: model.imageInputModes,
    imageSpec: model.imageSpec,
    videoInputModes: model.videoInputModes,
    videoSpec: model.videoSpec,
    loadingModelSpec: model.loading,
    modelSpecUnavailable: model.unavailable,
  });
  return { ...references, ...model, ...readiness };
}
