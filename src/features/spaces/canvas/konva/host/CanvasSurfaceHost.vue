<script setup lang="ts">
import { onBeforeUnmount, onMounted, shallowRef, useTemplateRef, watch } from "vue";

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
  loading?: boolean | undefined;
  spaceId: string;
}>();
const emit = defineEmits<{ exchangeReady: [exchange: CanvasExchangePort] }>();
defineSlots<{
  "node-content"(props: CanvasNodeContentSlotProps): unknown;
  world(): unknown;
  "world-screen"(): unknown;
}>();
const surface = useTemplateRef<InstanceType<typeof KonvaCanvasSurface>>("surface");
const session = useCanvasDocumentSession({
  snapshot: () => props.sceneInput.editSnapshot,
  persistence: () => props.persistence,
  ensurePersisted: () => props.ensurePersisted(),
  flushLiveViewport: () => surface.value?.flushViewport(),
  initialViewState: () => props.initialViewState,
  loading: () => Boolean(props.loading),
  reportError: props.events.onError,
  spaceId: () => props.spaceId,
});
/**
 * Keeps `sceneInput` strictly aligned with `session.documentSpaceId` so `KonvaCanvasSurface`
 * never renders a split-brain frame combining the incoming Space's `sceneInput` with the outgoing
 * Space's `document` while an uncached Space's persisted viewport is loading asynchronously.
 */
const committedSceneInput = shallowRef<CanvasSceneInput>(props.sceneInput);
let editorReady = false;
let pendingSpaceStart = false;

function publishExchangePort() {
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
}

const surfaceEvents: CanvasHostEvents = {
  ...props.events,
  onViewportFrame(viewport) {
    props.events.onViewportFrame?.(viewport);
  },
  onViewportReset(viewport) {
    props.events.onViewportReset?.(viewport);
  },
  onViewportChange(viewport) {
    session.viewportChanged(viewport);
    props.events.onViewportChange(viewport);
  },
  onReady(editor) {
    editorReady = true;
    props.events.onReady(editor);
    publishExchangePort();
  },
};

function commitJsonCanvasImport(request: CanvasJsonImportDraft) {
  return props.importJsonCanvas({ ...request, baseRevision: props.sceneInput.editSnapshot.editRevision });
}

function startActiveSpaceSession() {
  pendingSpaceStart = false;
  void session.start().catch(props.events.onError);
  if (editorReady) publishExchangePort();
}

// All prop watchers intentionally use Vue's default `flush: "pre"` phase so they run AFTER
// `updateProps` finishes patching every sibling prop (`spaceId`, `sceneInput`, `initialViewState`,
// `loading`, `renderingEnabled`, `persistence`) atomically, and BEFORE `<KonvaCanvasSurface>`
// re-renders. Using `flush: "sync"` here would fire mid-`updateProps` and read outgoing Space props
// under the incoming `spaceId`, poisoning the incoming Space's cached viewport.
watch(
  () => props.spaceId,
  () => {
    void session.flushView().catch(props.events.onError);
    // Skip rebuilding the hidden canvas when switching to an editor tab (MD/Video/future) of
    // another Space; resume immediately once the user activates a canvas tab again.
    if (!props.renderingEnabled && !props.loading) {
      pendingSpaceStart = true;
      return;
    }
    startActiveSpaceSession();
  },
);
watch(
  () => props.renderingEnabled,
  (enabled) => {
    if (enabled && pendingSpaceStart) startActiveSpaceSession();
  },
);
watch(
  [() => session.documentSpaceId.value, () => props.sceneInput],
  ([docSpaceId, nextSceneInput]) => {
    if (docSpaceId === props.spaceId) {
      committedSceneInput.value = nextSceneInput;
    }
  },
  { immediate: true },
);
watch(
  () => props.initialViewState,
  (viewState) => {
    if (!pendingSpaceStart && viewState !== undefined) {
      session.seedInitialViewState(props.spaceId, viewState);
    }
  },
);
watch(
  () => props.loading,
  (loading) => {
    if (!loading) {
      if (!props.renderingEnabled) {
        pendingSpaceStart = true;
        return;
      }
      if (pendingSpaceStart) startActiveSpaceSession();
      else void session.completeDeferredStart().catch(props.events.onError);
    }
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
  () => {
    if (!pendingSpaceStart) session.synchronizeSnapshot();
  },
);
onMounted(() => startActiveSpaceSession());
onBeforeUnmount(() => session.dispose());
</script>

<template>
  <!--
    Single persistent KonvaCanvasSurface across all Space tabs (VS Code model-swap pattern).
    Switching Spaces swaps `document`, `committedSceneInput`, and `spaceId` atomically in-place
    with zero Konva stage reallocation and O(1) GPU backing-store memory regardless of tab count.
  -->
  <KonvaCanvasSurface
    ref="surface"
    v-if="session.document.value"
    :space-id="session.documentSpaceId.value"
    :background="background"
    :document="session.document.value"
    :scene-input="committedSceneInput"
    :events="surfaceEvents"
    :focus-node-ids="focusNodeIds"
    :group-scope-path="groupScopePath"
    :interaction-enabled="interactionEnabled"
    :navigation-enabled="navigationEnabled"
    :rendering-enabled="renderingEnabled && session.documentSpaceId.value === spaceId"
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
