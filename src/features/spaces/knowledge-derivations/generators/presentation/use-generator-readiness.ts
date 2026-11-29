import { computed, type ComputedRef } from "vue";

import { canStartWith } from "../../../../../foundation/ai/ai-readiness";
import { useAiReadiness } from "../../../../../foundation/ai/use-ai-readiness";
import { useNodeOperationGate } from "../../../canvas/use-node-operation-gate";
import type { VideoInputMode } from "../../../../../shared/contracts/generated/VideoInputMode";
import type { VideoModelSpec } from "../../../../../shared/contracts/generated/VideoModelSpec";
import type { TaskTarget } from "../../../../../shared/contracts/generated/TaskTarget";
import { canGenerate, type CanvasGenerator } from "../canvas-generator";
import { GENERATOR_KINDS, type GeneratorKind } from "../generator-kinds";

interface Options {
  generator: ComputedRef<CanvasGenerator>;
  kind: ComputedRef<GeneratorKind>;
  target: ComputedRef<TaskTarget | undefined>;
  prompt: ComputedRef<string>;
  sourcesReady: ComputedRef<boolean>;
  preparing: ComputedRef<boolean>;
  unreadable: ComputedRef<boolean>;
  videoInputModes: ComputedRef<readonly VideoInputMode[]>;
  videoSpec: ComputedRef<VideoModelSpec | null>;
  loadingVideoSpec: ComputedRef<boolean>;
  videoUnavailable: ComputedRef<boolean>;
}

export function useGeneratorReadiness(options: Options) {
  const operations = useNodeOperationGate();
  const readiness = useAiReadiness(() => [{
    kind: "routed",
    purpose: GENERATOR_KINDS[options.kind.value].purpose,
    target: options.target.value,
  }]);
  const modeSupported = computed(() =>
    options.generator.value.kind !== "video" ||
    options.videoInputModes.value.includes(options.generator.value.videoInputMode));
  const parametersSupported = computed(() => {
    if (options.generator.value.kind !== "video" || options.target.value?.type === "agent") return true;
    const spec = options.videoSpec.value;
    const generator = options.generator.value;
    return Boolean(spec &&
      spec.supportedDurationsSeconds.includes(generator.durationSeconds) &&
      (!spec.aspectRatios.length || spec.aspectRatios.includes(generator.aspectRatio)));
  });
  const blocked = computed(() => {
    if (options.preparing.value) return "spaces.creation.generator.references.blocked.preparing";
    if (options.unreadable.value) return "spaces.creation.generator.references.blocked.unreadable";
    if (!options.target.value || !canStartWith(readiness.value))
      return "spaces.creation.generator.blocked.noTarget";
    if (options.generator.value.kind === "video" && options.loadingVideoSpec.value)
      return "spaces.creation.generator.blocked.loadingCapabilities";
    if (options.generator.value.kind === "video" && options.videoUnavailable.value)
      return "spaces.creation.generator.blocked.unavailableModel";
    if (options.generator.value.kind === "video" && !modeSupported.value)
      return "spaces.creation.generator.blocked.unsupportedMode";
    if (options.generator.value.kind === "video" && !parametersSupported.value)
      return "spaces.creation.generator.blocked.unsupportedParameters";
    if (!options.prompt.value.trim()) return "spaces.creation.generator.blocked.emptyPrompt";
    return undefined;
  });
  const ready = computed(() =>
    canGenerate(options.generator.value) &&
    canStartWith(readiness.value) &&
    modeSupported.value &&
    parametersSupported.value &&
    !options.loadingVideoSpec.value &&
    !options.videoUnavailable.value &&
    options.sourcesReady.value &&
    operations.allows("derive"));
  return { readiness, blocked, ready };
}
