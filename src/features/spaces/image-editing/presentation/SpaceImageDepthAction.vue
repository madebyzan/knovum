<script setup lang="ts">
import { Layers } from "@lucide/vue";
import { computed } from "vue";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { availableWhen } from "../../../../shared/contracts/action-availability";
import type { ImageExecutionTarget } from "../../../../shared/contracts/generated/spaces/ImageExecutionTarget";
import { toast } from "../../../../shared/ui/toast";
import { deriveImage } from "../../actions/image-operation";
import { useNodeOperationGate } from "../../canvas/host/use-node-operation-gate";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import type { SpaceImagePayload } from "../../model/nodes/node-payload";
import type { ImageActionAvailability } from "./canvas/image-action-availability";
import SpaceImageDirectAction from "./canvas/SpaceImageDirectAction.vue";

const props = defineProps<{ node: SpaceCanvasNode<SpaceImagePayload> }>();
const gate = useNodeOperationGate();
const availability = computed<ImageActionAvailability>(() =>
  availableWhen(gate.allows("derive") && Boolean(props.node.data.sourceRevision), "image_preparing"),
);

function depth(execution?: ImageExecutionTarget) {
  if (!gate.allows("derive") || !props.node.data.sourceRevision) return;
  void deriveImage(props.node, { kind: "generate-depth" }, { execution }).catch((cause: unknown) =>
    toast.error(getErrorMessage(cause)),
  );
}
</script>

<template>
  <SpaceImageDirectAction
    capability="imageDepth"
    :availability="availability"
    reason=""
    :icon="Layers"
    label-key="spaces.media.imageEditor.depth.action"
    menu-item
    @run="depth"
  />
</template>
