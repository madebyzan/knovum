<script setup lang="ts">
import { onBeforeUnmount, onMounted, useTemplateRef, watch } from "vue";

import type { CanvasPreferences } from "../../../../../shared/contracts/generated/core/CanvasPreferences";
import type { CanvasExchangePort } from "../../../canvas-exchange/canvas-exchange-port";
import { createJsonCanvasExchangePort } from "../../../canvas-exchange/json-canvas-exchange";
import type {
  CanvasImportReceipt,
  CanvasJsonImportDraft,
  CanvasJsonImportRequest,
} from "../../../canvas-exchange/json-canvas-import-contract";
import type { SpaceRelation } from "../../../model/relations/relation";
import type { SpacePersistenceState } from "../../../session/persistence-state";
import type { CanvasHostEvents } from "../../core/contracts/canvas-editor";
import type { CanvasViewport } from "../../core/contracts/canvas-editor-port";
import type { CanvasNodeContentSlotProps, CanvasSceneInput } from "../../core/contracts/canvas-surface";
import type { CanvasTool } from "../../core/contracts/canvas-tool";
import KonvaCanvasSurface from "../KonvaCanvasSurface.vue";
import { useCanvasDocumentSession } from "./use-canvas-document-session";

const props = defineProps<{
  background: CanvasPreferences;
  events: CanvasHostEvents;
  persistence: SpacePersistenceState;
  ensurePersisted(): Promise<void>;
  importJsonCanvas(request: CanvasJsonImportRequest): Promise<CanvasImportReceipt>;
  focusNodeIds: readonly string[];
  groupScopePath: readonly string[];
  interactionEnabled: boolean;
  navigationEnabled: boolean;
  renderingEnabled: boolean;
  canCommitCanvasGestures: boolean;
  tool: CanvasTool;
  sceneInput: CanvasSceneInput;
  exchangeRelations: readonly SpaceRelation[];
  initialViewState?: CanvasViewport | null | undefined;
  spaceId: string;
}>();
const emit = defineEmits<{ exchangeReady: [exchange: CanvasExchangePort] }>();
defineSlots<{
  "node-content"(props: CanvasNodeContentSlotProps): unknown;
  world(): unknown;
  "world-screen"(): unknown;
}>();
const session = useCanvasDocumentSession({
  snapshot: () => props.sceneInput.editSnapshot,
  persistence: () => props.persistence,
  ensurePersisted: () => props.ensurePersisted(),
  initialViewState: () => props.initialViewState,
  reportError: props.events.onError,
  spaceId: () => props.spaceId,
});
const surface = useTemplateRef<InstanceType<typeof KonvaCanvasSurface>>("surface");

const surfaceEvents: CanvasHostEvents = {
  ...props.events,
  onViewportFrame(viewport) {
    props.events.onViewportFrame?.(viewport);
  },
  onViewportChange(viewport) {
    session.viewportChanged(viewport);
    props.events.onViewportChange(viewport);
  },
  onReady(editor) {
    props.events.onReady(editor);
    emit(
      "exchangeReady",
      createJsonCanvasExchangePort({
        spaceId: props.spaceId,
        currentSpaceId: () => props.spaceId,
        snapshot: () => props.sceneInput.editSnapshot,
        nodes: () => props.sceneInput.nodes,
        relations: () => props.exchangeRelations,
        commitImport: commitJsonCanvasImport,
        transaction: props.events.onHistoryTransaction,
      }),
    );
  },
};

function commitJsonCanvasImport(request: CanvasJsonImportDraft) {
  return props.importJsonCanvas({ ...request, baseRevision: props.sceneInput.editSnapshot.editRevision });
}

watch(
  () => props.spaceId,
  () => {
    surface.value?.flushViewport();
    void session.start().catch(props.events.onError);
  },
);
watch(
  () => props.persistence,
  (persistence) => {
    if (persistence === "persisted") void session.persist().catch(props.events.onError);
  },
);
watch(
  () => props.sceneInput.editSnapshot,
  () => session.synchronizeSnapshot(),
);
onMounted(() => void session.start().catch(props.events.onError));
onBeforeUnmount(() => {
  surface.value?.flushViewport();
  session.dispose();
});
</script>

<template>
  <KonvaCanvasSurface
    ref="surface"
    v-if="session.document.value"
    :key="session.surfaceKey.value"
    :background="background"
    :document="session.document.value"
    :scene-input="sceneInput"
    :events="surfaceEvents"
    :focus-node-ids="focusNodeIds"
    :group-scope-path="groupScopePath"
    :interaction-enabled="interactionEnabled"
    :navigation-enabled="navigationEnabled"
    :rendering-enabled="renderingEnabled"
    :can-commit-canvas-gestures="canCommitCanvasGestures"
    :tool="tool"
    @document-change="session.documentChanged"
  >
    <template #node-content="content">
      <slot name="node-content" v-bind="content" />
    </template>
    <template #world>
      <slot name="world" />
    </template>
    <template #world-screen>
      <slot name="world-screen" />
    </template>
  </KonvaCanvasSurface>
</template>
