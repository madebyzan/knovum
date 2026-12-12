import { computed, shallowRef, toValue, type MaybeRefOrGetter } from "vue";
import { toast } from "vue-sonner";

import { openAiSettings } from "../../../../../foundation/ai/ai-settings-navigation";
import { useAiReadiness } from "../../../../../foundation/ai/use-ai-readiness";
import { getErrorMessage } from "../../../../../foundation/errors/error-format";
import { useLocalModelsQuery } from "../../../../../foundation/runtime/use-local-models-query";
import { canRunAction } from "../../../../../shared/contracts/action-availability";
import type { TaskTarget } from "../../../../../shared/contracts/generated/ai/TaskTarget";
import type { ImageExecutionTarget } from "../../../../../shared/contracts/generated/spaces/ImageExecutionTarget";
import type { ImageOperation } from "../../../../../shared/contracts/generated/spaces/ImageOperation";
import { useNodeOperationGate } from "../../../canvas/host/use-node-operation-gate";
import {
  preferredVerifiedImageTarget,
  verifiedImageTargetOptions,
} from "../../../derivation/image-model-targets";
import { deriveImage } from "../../../derivation/image-operation";
import { useImageOperationCapabilities } from "../../../derivation/use-image-operation-capabilities";
import { imageEditOf, rotatedImageSize } from "../../../model/media/image-edit";
import type { SpaceCanvasNode } from "../../../model/nodes/canvas-node";
import type { SpaceImagePayload } from "../../../model/nodes/node-payload";
import { imageActionAvailability, upscaleAvailability } from "./image-action-availability";
import { imageActionHelp } from "./image-action-help";
import { useImageSourceDimensionsStore } from "./image-source-dimensions-store";

interface ImageDerivationActionsInput {
  node: MaybeRefOrGetter<SpaceCanvasNode<SpaceImagePayload>>;
  mode: "upscale" | "angle";
  open: MaybeRefOrGetter<boolean>;
  close: () => void;
}

export function useImageDerivationActions({ node, mode, open, close }: ImageDerivationActionsInput) {
  const imageDimensions = useImageSourceDimensionsStore();
  const nodeOperations = useNodeOperationGate();
  const capabilities = useImageOperationCapabilities(open);
  const localModels = useLocalModelsQuery(() => mode === "upscale" && toValue(open));
  const busy = shallowRef(false);
  const selectedExecution = shallowRef<ImageExecutionTarget>();
  const remoteTarget = shallowRef<TaskTarget>();
  const configuredOptions = computed(
    () => capabilities.data.value?.targets.filter((option) => option.capability === "imageUpscaling") ?? [],
  );
  const targetOptions = computed(() =>
    verifiedImageTargetOptions(configuredOptions.value, localModels.data.value ?? [], "imageUpscaling"),
  );
  const executionOption = computed(() => {
    const selected = selectedExecution.value;
    if (selected)
      return configuredOptions.value.find(
        (option) => JSON.stringify(option.execution) === JSON.stringify(selected),
      );
    return (
      preferredVerifiedImageTarget(targetOptions.value) ??
      configuredOptions.value.find((option) => option.selected)
    );
  });
  const readiness = useAiReadiness(() => {
    const execution = mode === "upscale" ? executionOption.value?.execution : undefined;
    return execution?.type === "local" ? [{ kind: "localModel", model: execution.model }] : [];
  });
  const dimensions = computed(() => {
    const currentNode = toValue(node);
    const loaded = imageDimensions.forNode(currentNode.id, currentNode.data.sourceRevision);
    const width = currentNode.data.intrinsicWidth ?? loaded?.width;
    const height = currentNode.data.intrinsicHeight ?? loaded?.height;
    if (!width || !height) return undefined;
    const edit = imageEditOf(currentNode.data);
    return rotatedImageSize(width * edit.crop.width, height * edit.crop.height, edit.rotation);
  });
  const availability = computed(() =>
    imageActionAvailability({
      sourceReady: Boolean(toValue(node).data.sourceRevision),
      editing: !nodeOperations.allows("derive"),
      capability: capabilities.isFetching.value
        ? undefined
        : mode === "upscale"
          ? executionOption.value?.availability
          : capabilities.data.value?.multiAngle,
      failed:
        (capabilities.isError.value || (mode === "upscale" && localModels.isError.value)) &&
        !capabilities.isFetching.value,
      busy: busy.value,
    }),
  );
  const help = computed(() => imageActionHelp(availability.value));

  function targetDimensions(longEdge: number) {
    const source = dimensions.value;
    if (!source) return undefined;
    const scale = longEdge / Math.max(source.width, source.height);
    return `${Math.round(source.width * scale)} × ${Math.round(source.height * scale)}`;
  }

  function optionAvailability(size: number) {
    const target = executionOption.value;
    return target
      ? upscaleAvailability(availability.value, dimensions.value, size, target)
      : availability.value;
  }

  function openProviderSettings() {
    close();
    void openAiSettings("aiProviders");
  }

  async function run(operation: ImageOperation) {
    if (!nodeOperations.allows("derive") || !canRunAction(availability.value)) return;
    if (operation.kind === "upscale" && !canRunAction(optionAvailability(operation.targetLongEdge))) return;
    close();
    busy.value = true;
    try {
      await deriveImage(toValue(node), operation, {
        execution:
          mode === "upscale"
            ? executionOption.value?.execution
            : remoteTarget.value
              ? { type: "remote", target: remoteTarget.value }
              : undefined,
      });
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      busy.value = false;
    }
  }

  return {
    busy,
    targetOptions,
    executionOption,
    remoteTarget,
    selectExecution: (execution: ImageExecutionTarget) => (selectedExecution.value = execution),
    availability,
    readiness,
    help,
    targetDimensions,
    optionAvailability,
    openAiSettings: openProviderSettings,
    run,
  };
}
