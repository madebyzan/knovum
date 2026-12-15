<script setup lang="ts">
import { computed, onBeforeUnmount } from "vue";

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
  slot: CanvasSurfaceSlotState;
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

const slotRenderingEnabled = computed(() => props.renderingEnabled && props.slot.active);
const slotInteractionEnabled = computed(() => props.interactionEnabled && props.slot.active);

provideCanvasSlotContext({
  spaceId: computed(() => props.slot.spaceId),
  active: computed(() => props.slot.active),
  nodeById: computed(() => props.slot.wikiLinkSnapshot.nodeById),
  uniqueNodeByTitleNorm: computed(() => props.slot.wikiLinkSnapshot.uniqueNodeByTitleNorm),
  resolvedTitleSet: computed(() => props.slot.wikiLinkSnapshot.resolvedTitleSet),
});

const gatedEvents: CanvasHostEvents = {
  onCopyNodes: (nodes) => (props.slot.active ? props.baseEvents.onCopyNodes(nodes) : Promise.resolve()),
  onDeleteRelations: (ids) =>
    props.slot.active ? props.baseEvents.onDeleteRelations(ids) : Promise.resolve(),
  onCreateRelation: (sourceId, targetId) =>
    props.slot.active ? props.baseEvents.onCreateRelation(sourceId, targetId) : Promise.resolve(),
  onCreateTextNode: (kind, point) =>
    props.slot.active ? props.baseEvents.onCreateTextNode(kind, point) : Promise.resolve(undefined),
  onCreateSection: (frame) =>
    props.slot.active ? props.baseEvents.onCreateSection(frame) : Promise.resolve(),
  onExecuteSpaceEdit: (command) =>
    props.slot.active ? props.baseEvents.onExecuteSpaceEdit(command) : Promise.resolve(),
  onEnterGroup: (id) => {
    if (props.slot.active) props.baseEvents.onEnterGroup(id);
  },
  onExitGroup: () => (props.slot.active ? props.baseEvents.onExitGroup() : false),
  onClearGroupScope: () => {
    if (props.slot.active) props.baseEvents.onClearGroupScope();
  },
  onImportFiles: (files) => (props.slot.active ? props.baseEvents.onImportFiles(files) : Promise.resolve([])),
  onNodeActivate: (id) => (props.slot.active ? props.baseEvents.onNodeActivate(id) : Promise.resolve()),
  onPasteNodes: (point) =>
    props.slot.active ? props.baseEvents.onPasteNodes(point) : Promise.resolve(false),
  onError: (error) => {
    if (props.slot.active) props.baseEvents.onError(error);
  },
  onHistoryTransaction: (action) =>
    props.slot.active ? props.baseEvents.onHistoryTransaction(action) : Promise.resolve(),
  onDirectManipulationChange: (active) => {
    if (props.slot.active) props.baseEvents.onDirectManipulationChange(active);
  },
  onMutationPendingChange: (pending) => {
    if (props.slot.active) props.baseEvents.onMutationPendingChange(pending);
  },
  onReady: (editor) => emit("editorReady", props.slot.spaceId, editor),
  onSelectionChange: (selection) => {
    if (props.slot.active) props.baseEvents.onSelectionChange(selection);
  },
  onViewportFrame: (viewport) => {
    if (props.slot.active) props.baseEvents.onViewportFrame?.(viewport);
  },
  onViewportChange: (viewport) => {
    if (props.slot.active) props.baseEvents.onViewportChange(viewport);
  },
};

onBeforeUnmount(() => emit("slotUnmounted", props.slot.spaceId));
</script>

<template>
  <div
    class="absolute inset-0"
    :class="slot.active ? 'z-10' : 'pointer-events-none invisible z-0'"
    :inert="!slotRenderingEnabled"
  >
    <CanvasSurfaceHost
      :background="{ backgroundPattern: slot.backgroundPattern }"
      :rendering-enabled="slotRenderingEnabled"
      :events="gatedEvents"
      :persistence="slot.persistence"
      :ensure-persisted="ensurePersisted"
      :import-json-canvas="importJsonCanvas"
      :focus-node-ids="slot.focusNodeIds"
      :group-scope-path="slot.groupScopePath"
      :interaction-enabled="slotInteractionEnabled"
      :navigation-enabled="slot.hasCanvasObjects"
      :can-commit-canvas-gestures="canCommitCanvasGestures"
      :tool="tool"
      :space-id="slot.spaceId"
      :scene-input="slot.sceneInput"
      :exchange-relations="slot.exchangeRelations"
      :initial-view-state="slot.initialViewState"
      @exchange-ready="emit('exchangeReady', slot.spaceId, $event)"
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
        <SpaceCanvasGenerators v-if="slot.active" />
      </template>
      <template #world-screen>
        <SpaceCanvasGeneratorOverlay v-if="slot.active" />
      </template>
    </CanvasSurfaceHost>
  </div>
</template>
