import { computed, onBeforeUnmount, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

import { availableWhen, canRunAction } from "../../../../../shared/contracts/action-availability";
import type { ImageExecutionTarget } from "../../../../../shared/contracts/generated/spaces/ImageExecutionTarget";
import { useNodeOperationGate } from "../../../canvas/host/use-node-operation-gate";
import type {
  CreationIntentDecisions,
  CreationIntentId,
} from "../../../derivation/catalog/creation-intent-definitions";
import { useImageRemovalSessionStore } from "../../../derivation/image-removal-session-store";
import { useImageSelectionSessionStore } from "../../../derivation/image-selection-session-store";
import { deriveImageSet } from "../../../derivation/image-sets";
import type { SpaceCanvasNode } from "../../../model/nodes/canvas-node";
import type { SpaceImagePayload } from "../../../model/nodes/node-payload";
import { useImageCommentSessionStore } from "../../comments/image-comment-session-store";
import { useImageEditSessionStore, type ImageEditTool } from "../../image-edit-session-store";
import { imageToolAvailability, type ImageActionAvailability } from "./image-action-availability";
import { imageActionHelp } from "./image-action-help";
import { DIRECT_DERIVATIONS, type DirectImageDerivation } from "./image-derivation-actions";
import { useImageSourceDimensionsStore } from "./image-source-dimensions-store";
import { useImageLayersChoice } from "./use-image-layers-choice";

type ImagePopover = "upscale";

export type { DirectImageDerivation } from "./image-derivation-actions";

export function useImageNodeBarState(
  node: MaybeRefOrGetter<SpaceCanvasNode<SpaceImagePayload>>,
  derivations: MaybeRefOrGetter<CreationIntentDecisions>,
  invokeDerivation: (actionId: CreationIntentId, execution?: ImageExecutionTarget) => void,
) {
  const session = useImageEditSessionStore();
  const imageDimensions = useImageSourceDimensionsStore();
  const imageSelection = useImageSelectionSessionStore();
  const removal = useImageRemovalSessionStore();
  const nodeOperations = useNodeOperationGate();
  const comments = useImageCommentSessionStore();
  const layersChoice = useImageLayersChoice(
    (models) => void deriveImageSet("split-image-layers", toValue(node), models),
  );
  const openPopover = shallowRef<ImagePopover>();
  const activeTool = computed(() =>
    session.active?.nodeId === toValue(node).id ? session.active.tool : undefined,
  );
  const commenting = computed(() => comments.activeNodeId === toValue(node).id);
  const removing = computed(() => removal.active?.nodeId === toValue(node).id);
  const availabilityByDerivation = computed(() => {
    const idle = !session.active && !removal.active && !commenting.value;
    const currentDerivations = toValue(derivations);
    return Object.fromEntries(
      DIRECT_DERIVATIONS.map((actionId) => [
        actionId,
        canRunAction(currentDerivations[actionId])
          ? availableWhen(idle, "finish_image_edit")
          : { state: "hidden" as const },
      ]),
    ) as Record<DirectImageDerivation, ImageActionAvailability>;
  });
  const reasonByDerivation = computed(
    () =>
      Object.fromEntries(
        DIRECT_DERIVATIONS.map((actionId) => [
          actionId,
          imageActionHelp(availabilityByDerivation.value[actionId])?.label ?? "",
        ]),
      ) as Record<DirectImageDerivation, string>,
  );
  const dimensionsReady = computed(() => {
    const currentNode = toValue(node);
    const loaded = imageDimensions.forNode(currentNode.id, currentNode.data.sourceRevision);
    return Boolean(
      (currentNode.data.intrinsicWidth ?? loaded?.width) &&
      (currentNode.data.intrinsicHeight ?? loaded?.height),
    );
  });
  const interactiveAvailability = (busy: boolean) =>
    imageToolAvailability({
      sourceReady: Boolean(toValue(node).data.sourceRevision),
      editing: !nodeOperations.allows("derive"),
      busy,
    });
  const removalAvailability = computed(() => interactiveAvailability(removal.submitting));
  const removalReason = computed(() => imageActionHelp(removalAvailability.value)?.label ?? "");
  const selectionAvailability = computed(() => interactiveAvailability(imageSelection.submitting));
  const selectionReason = computed(() => imageActionHelp(selectionAvailability.value)?.label ?? "");

  function beginTool(tool: ImageEditTool) {
    const currentNode = toValue(node);
    if (
      currentNode.data.imageDepth ||
      !nodeOperations.allows("edit") ||
      session.applying ||
      (tool === "crop" && !dimensionsReady.value)
    )
      return;
    if (commenting.value) comments.cancel();
    openPopover.value = undefined;
    session.begin(currentNode.id, tool);
  }

  function beginRemoval() {
    if (!canRunAction(removalAvailability.value)) return;
    openPopover.value = undefined;
    removal.begin(toValue(node).id);
  }

  function beginSelection() {
    if (!canRunAction(selectionAvailability.value)) return;
    openPopover.value = undefined;
    void imageSelection.begin(toValue(node));
  }

  function setPopover(mode: ImagePopover, open: boolean) {
    if (!nodeOperations.allows("derive")) return;
    openPopover.value = open ? mode : openPopover.value === mode ? undefined : openPopover.value;
  }

  function beginAngle() {
    if (!nodeOperations.allows("derive")) return false;
    openPopover.value = undefined;
    return true;
  }

  function beginComment() {
    if (!nodeOperations.allows("edit") || session.applying) return;
    openPopover.value = undefined;
    comments.begin(toValue(node).id);
  }

  function runDirectDerivation(actionId: DirectImageDerivation, execution?: ImageExecutionTarget) {
    if (!nodeOperations.allows("derive") || !canRunAction(availabilityByDerivation.value[actionId])) return;
    openPopover.value = undefined;
    if (actionId === "split-image-layers") void layersChoice.begin();
    else invokeDerivation(actionId, execution);
  }

  function cancelNodeSessions(nodeId: string | undefined) {
    if (imageSelection.active?.nodeId === nodeId) imageSelection.cancel();
    if (removal.active?.nodeId === nodeId) removal.cancel();
    if (comments.activeNodeId === nodeId) comments.cancel();
  }

  watch(
    () => toValue(node).id,
    (_next, previous) => {
      openPopover.value = undefined;
      layersChoice.cancel();
      cancelNodeSessions(previous);
    },
  );
  onBeforeUnmount(() => cancelNodeSessions(toValue(node).id));

  return {
    openPopover,
    layersChoice,
    activeTool,
    removing,
    commenting,
    availabilityByDerivation,
    reasonByDerivation,
    dimensionsReady,
    removalAvailability,
    removalReason,
    selectionAvailability,
    selectionReason,
    beginTool,
    beginRemoval,
    beginSelection,
    setPopover,
    beginAngle,
    beginComment,
    runDirectDerivation,
  };
}
