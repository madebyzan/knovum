<script setup lang="ts">
import { computed, onBeforeUnmount, shallowRef, useTemplateRef, watch } from "vue";

import type { CanvasExchangePort } from "../../../canvas-exchange/canvas-exchange-port";
import type {
  CanvasImportReceipt,
  CanvasJsonImportRequest,
} from "../../../canvas-exchange/json-canvas-import-contract";
import SpaceCanvasGeneratorOverlay from "../../../derivation/generators/presentation/SpaceCanvasGeneratorOverlay.vue";
import SpaceCanvasGenerators from "../../../derivation/generators/presentation/SpaceCanvasGenerators.vue";
import type { SpaceCanvasNode } from "../../../model/nodes/canvas-node";
import type { CanvasHostEvents } from "../../core/contracts/canvas-editor";
import type {
  CanvasContentHeightMeasurement,
  CanvasEditorPort,
} from "../../core/contracts/canvas-editor-port";
import type { CanvasTool } from "../../core/contracts/canvas-tool";
import CanvasSurfaceHost from "../../konva/host/CanvasSurfaceHost.vue";
import { provideCanvasSlotContext } from "./canvas-slot-context";
import SpaceCanvasNodeContent from "./nodes/SpaceCanvasNodeContent.vue";
import type { CanvasSurfaceSlotState } from "./use-canvas-surface-pool";

const props = defineProps<{
  surfaceSlot: CanvasSurfaceSlotState;
  renderingEnabled: boolean;
  interactionEnabled: boolean;
  canCommitCanvasGestures: boolean;
  tool: CanvasTool;
  baseEvents: CanvasHostEvents;
  ensurePersisted(): Promise<void>;
  importJsonCanvas(request: CanvasJsonImportRequest): Promise<CanvasImportReceipt>;
  persistNodeContent(nodeId: string, payload: SpaceCanvasNode["data"]): Promise<void>;
  fitContentHeight(nodeId: string, measurement: CanvasContentHeightMeasurement): void;
}>();

const emit = defineEmits<{
  editorReady: [spaceId: string, editor: CanvasEditorPort];
  exchangeReady: [spaceId: string, exchange: CanvasExchangePort];
  slotUnmounted: [spaceId: string];
}>();

const slotEl = useTemplateRef<HTMLElement>("slotEl");
const frozenBox = shallowRef<{ width: number; height: number }>();
watch(
  () => props.surfaceSlot.active,
  (active, wasActive) => {
    if (active) {
      frozenBox.value = undefined;
      return;
    }
    if (wasActive && slotEl.value) {
      const width = slotEl.value.offsetWidth;
      const height = slotEl.value.offsetHeight;
      if (width > 0 && height > 0) frozenBox.value = { width, height };
    }
  },
  { flush: "sync" },
);
const slotBoxStyle = computed(() =>
  !props.surfaceSlot.active && frozenBox.value
    ? { width: `${frozenBox.value.width}px`, height: `${frozenBox.value.height}px` }
    : undefined,
);
const slotRenderingEnabled = computed(() => props.renderingEnabled && props.surfaceSlot.active);
const slotInteractionEnabled = computed(() => props.interactionEnabled && props.surfaceSlot.active);
const backgroundPattern = computed(() => props.surfaceSlot.backgroundPattern);
const backgroundConfig = computed(() => ({ backgroundPattern: backgroundPattern.value }));

provideCanvasSlotContext({
  spaceId: computed(() => props.surfaceSlot.spaceId),
  active: computed(() => props.surfaceSlot.active),
  nodeById: computed(() => props.surfaceSlot.wikiLinkSnapshot.nodeById),
  uniqueNodeByTitleNorm: computed(() => props.surfaceSlot.wikiLinkSnapshot.uniqueNodeByTitleNorm),
  resolvedTitleSet: computed(() => props.surfaceSlot.wikiLinkSnapshot.resolvedTitleSet),
});

const gatedEvents: CanvasHostEvents = {
  onCopyNodes: (nodes) =>
    props.surfaceSlot.active ? props.baseEvents.onCopyNodes(nodes) : Promise.resolve(),
  onDeleteRelations: (ids) =>
    props.surfaceSlot.active ? props.baseEvents.onDeleteRelations(ids) : Promise.resolve(),
  onCreateRelation: (sourceId, targetId) =>
    props.surfaceSlot.active ? props.baseEvents.onCreateRelation(sourceId, targetId) : Promise.resolve(),
  onCreateTextNode: (kind, point) =>
    props.surfaceSlot.active ? props.baseEvents.onCreateTextNode(kind, point) : Promise.resolve(undefined),
  onCreateSection: (frame) =>
    props.surfaceSlot.active ? props.baseEvents.onCreateSection(frame) : Promise.resolve(),
  onExecuteSpaceEdit: (command) =>
    props.surfaceSlot.active ? props.baseEvents.onExecuteSpaceEdit(command) : Promise.resolve(),
  onEnterGroup: (id) => {
    if (props.surfaceSlot.active) props.baseEvents.onEnterGroup(id);
  },
  onExitGroup: () => (props.surfaceSlot.active ? props.baseEvents.onExitGroup() : false),
  onClearGroupScope: () => {
    if (props.surfaceSlot.active) props.baseEvents.onClearGroupScope();
  },
  onImportFiles: (files) =>
    props.surfaceSlot.active ? props.baseEvents.onImportFiles(files) : Promise.resolve([]),
  onNodeActivate: (id) =>
    props.surfaceSlot.active ? props.baseEvents.onNodeActivate(id) : Promise.resolve(),
  onPasteNodes: (point) =>
    props.surfaceSlot.active ? props.baseEvents.onPasteNodes(point) : Promise.resolve(false),
  onError: (error) => {
    if (props.surfaceSlot.active) props.baseEvents.onError(error);
  },
  onHistoryTransaction: (action) =>
    props.surfaceSlot.active ? props.baseEvents.onHistoryTransaction(action) : Promise.resolve(),
  onDirectManipulationChange: (active) => {
    if (props.surfaceSlot.active) props.baseEvents.onDirectManipulationChange(active);
  },
  onMutationPendingChange: (pending) => {
    if (props.surfaceSlot.active) props.baseEvents.onMutationPendingChange(pending);
  },
  onReady: (editor) => emit("editorReady", props.surfaceSlot.spaceId, editor),
  onSelectionChange: (selection) => {
    if (props.surfaceSlot.active) props.baseEvents.onSelectionChange(selection);
  },
  onViewportFrame: (viewport) => {
    if (props.surfaceSlot.active) props.baseEvents.onViewportFrame?.(viewport);
  },
  onViewportChange: (viewport) => {
    if (props.surfaceSlot.active) props.baseEvents.onViewportChange(viewport);
  },
};

onBeforeUnmount(() => emit("slotUnmounted", props.surfaceSlot.spaceId));
</script>

<template>
  <!--
    Opaque stacking (`z-10` active over `z-0` inactive) with `contain: strict` keeps inactive warm
    slots painted and isolated under the active surface instead of toggling `visibility: hidden`,
    which would force WKWebView to re-rasterize the entire mounted card tree on every warm return.
  -->
  <div
    ref="slotEl"
    class="absolute isolate bg-surface-canvas [contain:strict]"
    :class="
      surfaceSlot.active
        ? 'inset-0 z-10'
        : frozenBox
          ? 'top-0 left-0 pointer-events-none z-0'
          : 'inset-0 pointer-events-none z-0'
    "
    :style="slotBoxStyle"
    :inert="!slotRenderingEnabled"
  >
    <CanvasSurfaceHost
      :background="backgroundConfig"
      :rendering-enabled="slotRenderingEnabled"
      :events="gatedEvents"
      :persistence="surfaceSlot.persistence"
      :ensure-persisted="ensurePersisted"
      :import-json-canvas="importJsonCanvas"
      :focus-node-ids="surfaceSlot.focusNodeIds"
      :group-scope-path="surfaceSlot.groupScopePath"
      :interaction-enabled="slotInteractionEnabled"
      :navigation-enabled="surfaceSlot.hasCanvasObjects"
      :can-commit-canvas-gestures="canCommitCanvasGestures"
      :tool="tool"
      :space-id="surfaceSlot.spaceId"
      :scene-input="surfaceSlot.sceneInput"
      :exchange-relations="surfaceSlot.exchangeRelations"
      :initial-view-state="surfaceSlot.initialViewState"
      @exchange-ready="emit('exchangeReady', surfaceSlot.spaceId, $event)"
    >
      <template #node-content="{ interactive, layout, node, previewPolicy }">
        <SpaceCanvasNodeContent
          :layout="layout"
          :node="node"
          :preview-policy="previewPolicy"
          :interactive="interactive"
          :persist="persistNodeContent"
          :fit-content-height="fitContentHeight"
        />
      </template>
      <template #world>
        <SpaceCanvasGenerators v-if="surfaceSlot.active" />
      </template>
      <template #world-screen>
        <SpaceCanvasGeneratorOverlay v-if="surfaceSlot.active" />
      </template>
    </CanvasSurfaceHost>
  </div>
</template>
