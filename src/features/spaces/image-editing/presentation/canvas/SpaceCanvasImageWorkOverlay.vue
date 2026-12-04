<script setup lang="ts">
import { computed, type CSSProperties } from "vue";
import { useI18n } from "vue-i18n";

import {
  nodePayloadWork,
  type CanvasNodeWork,
} from "../../../canvas/workbench/presentation/nodes/canvas-node-work";
import SpaceCanvasProcessingState from "../../../canvas/workbench/presentation/nodes/SpaceCanvasProcessingState.vue";
import SpaceCanvasWorkEffect from "../../../canvas/workbench/presentation/nodes/SpaceCanvasWorkEffect.vue";
import type { SpaceImagePayload } from "../../../model/nodes/node-payload";
import { useImageEditSessionStore } from "../../image-edit-session-store";

const props = defineProps<{
  id: string;
  data: SpaceImagePayload;
  loadState: "idle" | "loading" | "ready" | "failed";
  rasterReady?: boolean;
  rasterError?: boolean;
  imageRect: { left: number; top: number; width: number; height: number } | undefined;
}>();
const { t } = useI18n();
const session = useImageEditSessionStore();
const work = computed(() => nodePayloadWork(props.data));
const effectiveLoadState = computed(() =>
  props.rasterError
    ? "failed"
    : props.loadState === "ready" && props.rasterReady === false
      ? "loading"
      : props.loadState,
);
const unavailableWork = computed<
  (Pick<CanvasNodeWork, "phase" | "labelKey"> & { appearance: "work" | "loading" }) | undefined
>(() => {
  if (effectiveLoadState.value === "failed")
    return { phase: "failed", labelKey: "spaces.processing.imageUnavailable", appearance: "work" };
  if (effectiveLoadState.value === "loading")
    return { phase: "active", labelKey: "spaces.processing.loadingImage", appearance: "loading" };
  return work.value?.surface === "content" ? { ...work.value, appearance: "work" } : undefined;
});
const applyingRegion = computed<CSSProperties | undefined>(() => {
  const active = session.active;
  const rect = props.imageRect;
  if (!session.applying || active?.nodeId !== props.id || !rect) return undefined;
  const crop = active.tool === "crop" ? active.draft.crop : { x: 0, y: 0, width: 1, height: 1 };
  return {
    left: `${rect.left + crop.x * rect.width}px`,
    top: `${rect.top + crop.y * rect.height}px`,
    width: `${crop.width * rect.width}px`,
    height: `${crop.height * rect.height}px`,
  };
});
</script>

<template>
  <Transition
    leave-active-class="transition-opacity duration-220 motion-reduce:transition-none"
    leave-to-class="opacity-0"
  >
    <div
      v-if="unavailableWork"
      :key="unavailableWork.phase"
      class="pointer-events-none absolute inset-0 flex"
    >
      <SpaceCanvasProcessingState
        :node-id="id"
        :label="t(unavailableWork.labelKey)"
        :phase="unavailableWork.phase"
        :appearance="unavailableWork.appearance"
      />
    </div>
  </Transition>
  <div v-if="applyingRegion" class="pointer-events-none absolute overflow-hidden" :style="applyingRegion">
    <SpaceCanvasWorkEffect placement="selection" />
  </div>
</template>
