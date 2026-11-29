import { computed, type ComputedRef } from "vue";

import { canStartWith } from "../../../../../foundation/ai/ai-readiness";
import { useAiReadiness } from "../../../../../foundation/ai/use-ai-readiness";
import { useNodeOperationGate } from "../../../canvas/use-node-operation-gate";
import type { ImageInputMode } from "../../../../../shared/contracts/generated/ImageInputMode";
import type { ImageModelSpec } from "../../../../../shared/contracts/generated/ImageModelSpec";
import type { VideoInputMode } from "../../../../../shared/contracts/generated/VideoInputMode";
import type { VideoModelSpec } from "../../../../../shared/contracts/generated/VideoModelSpec";
import type { TaskTarget } from "../../../../../shared/contracts/generated/TaskTarget";
import type { ReferenceView } from "./use-reference-readings";
import { canGenerate, type CanvasGenerator } from "../canvas-generator";
import { GENERATOR_KINDS, type GeneratorKind } from "../generator-kinds";

interface Options {
  generator: ComputedRef<CanvasGenerator>;
  kind: ComputedRef<GeneratorKind>;
  target: ComputedRef<TaskTarget | undefined>;
  prompt: ComputedRef<string>;
  references: ComputedRef<readonly ReferenceView[]>;
  sourcesReady: ComputedRef<boolean>;
  preparing: ComputedRef<boolean>;
  unreadable: ComputedRef<boolean>;
  imageInputModes: ComputedRef<readonly ImageInputMode[]>;
  imageSpec: ComputedRef<ImageModelSpec | null>;
  videoInputModes: ComputedRef<readonly VideoInputMode[]>;
  videoSpec: ComputedRef<VideoModelSpec | null>;
  loadingModelSpec: ComputedRef<boolean>;
  modelSpecUnavailable: ComputedRef<boolean>;
}

export function useGeneratorReadiness(options: Options) {
  const operations = useNodeOperationGate();
  const readiness = useAiReadiness(() => [{
    kind: "routed",
    purpose: GENERATOR_KINDS[options.kind.value].purpose,
    target: options.target.value,
  }]);
  const imageReferenceCount = computed(
    () => options.references.value.filter((reference) => reference.kind === "image").length,
  );
  const imageModeSupported = computed(() => {
    if (options.generator.value.kind !== "image" || options.target.value?.type === "agent") return true;
    const count = imageReferenceCount.value;
    const modes = options.imageInputModes.value;
    if (!modes.length) return false;
    if (count === 0) return modes.includes("text-to-image");
    if (count === 1) return modes.includes("image-to-image");
    return modes.includes("multi-reference") &&
      count <= (options.imageSpec.value?.maxReferenceImages ?? 0);
  });
  const modeSupported = computed(() =>
    options.generator.value.kind !== "video" ||
    options.videoInputModes.value.includes(options.generator.value.videoInputMode));
  const referenceCountSupported = computed(() => {
    if (
      options.generator.value.kind !== "video" ||
      options.target.value?.type === "agent"
    ) return true;
    const count = imageReferenceCount.value;
    switch (options.generator.value.videoInputMode) {
      case "text-to-video":
        return count === 0;
      case "image-to-video":
        return count === 1;
      case "first-last-frame":
        return count === 2;
      case "reference-images":
        return count > 0 &&
          (!options.videoSpec.value || count <= options.videoSpec.value.maxReferenceImages);
    }
  });
  const parametersSupported = computed(() => {
    const generator = options.generator.value;
    if (generator.kind === "image") {
      if (options.target.value?.type === "agent") return true;
      const ratios = options.imageSpec.value?.aspectRatios ?? [];
      return !ratios.length || ratios.includes(generator.aspectRatio);
    }
    if (generator.kind !== "video" || options.target.value?.type === "agent") return true;
    const spec = options.videoSpec.value;
    return Boolean(spec &&
      spec.supportedDurationsSeconds.includes(generator.durationSeconds) &&
      (!spec.aspectRatios.length || spec.aspectRatios.includes(generator.aspectRatio)) &&
      referenceCountSupported.value);
  });
  const blocked = computed(() => {
    if (options.preparing.value) return "spaces.creation.generator.references.blocked.preparing";
    if (options.unreadable.value) return "spaces.creation.generator.references.blocked.unreadable";
    if (!options.target.value || !canStartWith(readiness.value))
      return "spaces.creation.generator.blocked.noTarget";
    if (options.generator.value.kind === "image" && options.loadingModelSpec.value)
      return "spaces.creation.generator.blocked.loadingCapabilities";
    if (options.generator.value.kind === "image" && options.modelSpecUnavailable.value)
      return "spaces.creation.generator.blocked.unavailableModel";
    if (options.generator.value.kind === "image" && !imageModeSupported.value)
      return "spaces.creation.generator.blocked.unsupportedReferences";
    if (options.generator.value.kind === "image" && !parametersSupported.value)
      return "spaces.creation.generator.blocked.unsupportedParameters";
    if (options.generator.value.kind === "video" && options.loadingModelSpec.value)
      return "spaces.creation.generator.blocked.loadingCapabilities";
    if (options.generator.value.kind === "video" && options.modelSpecUnavailable.value)
      return "spaces.creation.generator.blocked.unavailableModel";
    if (options.generator.value.kind === "video" && !modeSupported.value)
      return "spaces.creation.generator.blocked.unsupportedMode";
    if (options.generator.value.kind === "video" && !referenceCountSupported.value)
      return "spaces.creation.generator.blocked.unsupportedReferences";
    if (options.generator.value.kind === "video" && !parametersSupported.value)
      return "spaces.creation.generator.blocked.unsupportedParameters";
    if (!options.prompt.value.trim()) return "spaces.creation.generator.blocked.emptyPrompt";
    return undefined;
  });
  const ready = computed(() =>
    canGenerate(options.generator.value) &&
    canStartWith(readiness.value) &&
    modeSupported.value &&
    imageModeSupported.value &&
    referenceCountSupported.value &&
    parametersSupported.value &&
    !options.loadingModelSpec.value &&
    !options.modelSpecUnavailable.value &&
    options.sourcesReady.value &&
    operations.allows("derive"));
  return { readiness, blocked, ready };
}
