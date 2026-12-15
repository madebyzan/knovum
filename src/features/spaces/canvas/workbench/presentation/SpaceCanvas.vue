<script setup lang="ts">
import { computed, provide, useTemplateRef, watch } from "vue";

import { usePreferencesStore } from "../../../../../foundation/preferences/preferences-store";
import { overlayScopeVisibleKey } from "../../../../../shared/contracts/overlay-scope-visibility";
import { useCanvasGeneratorStore } from "../../../derivation/generators/generator-store";
import { useSpaceCanvasImports } from "../../../ingestion/files/presentation/use-space-canvas-imports";
import { useSourceUpdateCounts } from "../../../knowledge/use-source-updates";
import { createCanvasSelectionActions } from "../../../session/actions/canvas-selection-actions";
import {
  currentCanvasEditor,
  updateCanvasDirectManipulationProjection,
  getCanvasEditorSession,
} from "../../../session/canvas/editor-session";
import { isSpaceNodeOpenable, openSpaceNode } from "../../../session/canvas/selection-actions";
import SpaceLoadRail from "../../../session/presentation/SpaceLoadRail.vue";
import { useSpaceStore } from "../../../session/space-store";
import type { CanvasSceneInput } from "../../core/contracts/canvas-surface";
import { useCanvasToolStore } from "../../host/canvas-tool-store";
import { useNodeOperationGate } from "../../host/use-node-operation-gate";
import { createCanvasContentLayoutCoordinator } from "./canvas-content-layout-coordinator";
import { createCanvasNodeContentPersistence } from "./canvas-node-content-persistence";
import { createSpaceCanvasEvents } from "./space-canvas-events";
import SpaceCanvasProductLayer from "./SpaceCanvasProductLayer.vue";
import SpaceCanvasSlot from "./SpaceCanvasSlot.vue";
import { useCanvasContentLayoutSession } from "./use-canvas-content-layout-session";
import { useCanvasNavigationRequests } from "./use-canvas-navigation-requests";
import { useCanvasSurfacePool } from "./use-canvas-surface-pool";
import { useCanvasTextCreation } from "./use-canvas-text-creation";
import { useSpaceCanvasLifecycle } from "./use-space-canvas-lifecycle";
import { useVisibleCanvasContent } from "./use-visible-canvas-content";

const props = defineProps<{ renderingEnabled: boolean }>();
provide(
  overlayScopeVisibleKey,
  computed(() => props.renderingEnabled),
);
const store = useSpaceStore();
const preferences = usePreferencesStore();
const tools = useCanvasToolStore();
const generators = useCanvasGeneratorStore();
const createTextNode = useCanvasTextCreation();
const editorSession = getCanvasEditorSession();
const operations = useNodeOperationGate();
const canCommitCanvasGestures = computed(() => operations.allowsGestureCommit());
const canvasRoot = useTemplateRef<HTMLElement>("canvasRoot");
const selection = createCanvasSelectionActions();
const persistNodeContent = createCanvasNodeContentPersistence();
const { visibleRelations } = useVisibleCanvasContent({
  nodes: () => store.nodes,
  relations: () => store.relations,
  relationKinds: () => store.relationKindFilter,
  relationStatuses: () => store.relationStatusFilter,
});
const sourceUpdateCounts = useSourceUpdateCounts();
const sceneInput = computed<CanvasSceneInput>(() => ({
  editSnapshot: store.editSnapshot,
  nodes: store.nodes,
  relations: visibleRelations.value,
  sourceUpdateCounts: sourceUpdateCounts.value,
}));
const hasCanvasObjects = computed(() => store.editSnapshot.structure.length > 0);
const initialEmpty = computed(
  () => !hasCanvasObjects.value && (tools.tool === "select" || tools.tool === "pan"),
);
const navigationRequests = useCanvasNavigationRequests();
const contentLayout = createCanvasContentLayoutCoordinator({
  directManipulation: () => editorSession.directManipulation.value,
  editor: currentCanvasEditor,
  projectDirectManipulation: updateCanvasDirectManipulationProjection,
  projectMutationPending: store.setCanvasMutationPending,
});
useCanvasContentLayoutSession(contentLayout);
function canvasToViewportPoint(point: { x: number; y: number }) {
  const editor = editorSession.activeEditor.value;
  if (!editor) throw new Error("The canvas editor must be mounted before projecting a canvas point");
  return editor.canvasToViewportPoint(point);
}
const spaceId = computed(() => {
  if (!store.activeSpaceId) throw new Error("An active space is required to mount its canvas");
  return store.activeSpaceId;
});
const lifecycle = useSpaceCanvasLifecycle({
  contentLayout,
  navigation: navigationRequests,
  spaceId,
});
watch(
  () => tools.tool,
  (tool) => {
    if (tool === "section") store.groupScopePath = [];
  },
);
const imports = useSpaceCanvasImports(canvasRoot);
const canvasError = computed(() => lifecycle.error.value ?? imports.error.value);

function dismissError() {
  lifecycle.error.value = undefined;
  imports.error.value = undefined;
}

async function activateNode(nodeId: string) {
  const node = store.nodes.find((candidate) => candidate.id === nodeId);
  if (!node) return;
  if (!operations.allows(node.data.kind === "note" || node.data.kind === "markdown" ? "edit" : "inspect"))
    return;
  editorSession.selectNodes([nodeId]);
  if (isSpaceNodeOpenable(node)) await openSpaceNode(node);
  else store.openSourceReader({ nodeId, pane: "info" });
}

const canvasEvents = createSpaceCanvasEvents({
  activateNode,
  attachEditor: lifecycle.attachEditor,
  contentLayout,
  createTextNode,
  imports,
  operations,
  reportError: lifecycle.reportError,
  selection,
});

const liveSlotSnapshot = computed(() => ({
  spaceId: spaceId.value,
  sceneInput: sceneInput.value,
  exchangeRelations: store.relations,
  focusNodeIds: store.canvasFocusIds,
  groupScopePath: store.groupScopePath,
  backgroundPattern: store.backgroundPattern ?? preferences.canvas.backgroundPattern,
  persistence: store.spacePersistence(spaceId.value),
  hasCanvasObjects: hasCanvasObjects.value,
  initialViewState: store.canvasViewState,
  wikiLinkSnapshot: {
    nodeById: store.nodeById,
    uniqueNodeByTitleNorm: store.uniqueNodeByTitleNorm,
    resolvedTitleSet: store.resolvedTitleSet,
  },
}));

const surfacePool = useCanvasSurfacePool({
  activeSpaceId: () => spaceId.value,
  activeSpaceLoading: () => store.loading,
  deferSwitchFrame: true,
  openTabs: () => store.tabs,
  liveSnapshot: () => liveSlotSnapshot.value,
});

const surfacePreparing = computed(
  () =>
    props.renderingEnabled &&
    !store.loading &&
    !lifecycle.error.value &&
    (surfacePool.switching.value || !editorSession.activeEditor.value),
);
</script>

<template>
  <section
    :inert="!renderingEnabled"
    ref="canvasRoot"
    class="relative h-full min-h-0 overflow-hidden bg-surface-canvas select-none"
    :class="!renderingEnabled && 'pointer-events-none'"
    @pointerdown.capture="generators.release($event.target)"
  >
    <!--
      Library, editor, and focus surfaces cover the canvas opaquely. Keeping the canvas painted
      (rather than toggling `visibility: hidden`) prevents WKWebView from re-rasterizing all
      mounted pooled slots when returning to a Space from the library or sidebar.
    -->
    <div v-if="surfacePreparing" class="pointer-events-none absolute inset-0 z-20 bg-surface-canvas">
      <SpaceLoadRail />
    </div>
    <div
      v-if="lifecycle.error.value && !editorSession.activeEditor.value"
      class="pointer-events-none absolute inset-0 z-20 grid place-items-center p-6 text-fg-secondary"
    >
      <p class="max-w-md text-center text-body-lg">{{ lifecycle.error.value }}</p>
    </div>
    <SpaceCanvasSlot
      v-for="surfaceSlot in surfacePool.slots.value"
      :key="surfaceSlot.spaceId"
      :surface-slot="surfaceSlot"
      :rendering-enabled="renderingEnabled"
      :interaction-enabled="renderingEnabled && !editorSession.transitioning.value"
      :can-commit-canvas-gestures="canCommitCanvasGestures"
      :tool="tools.tool"
      :base-events="canvasEvents"
      :ensure-persisted="store.ensureActiveSpacePersisted"
      :import-json-canvas="store.importJsonCanvas"
      :persist-node-content="persistNodeContent"
      :fit-content-height="contentLayout.fit"
      @editor-ready="lifecycle.attachEditorForSpace"
      @exchange-ready="lifecycle.attachExchangeForSpace"
      @slot-unmounted="lifecycle.releaseSpace"
    />
    <SpaceCanvasProductLayer
      v-if="
        renderingEnabled &&
        !store.loading &&
        editorSession.activeEditor.value &&
        !editorSession.transitioning.value
      "
      v-show="!surfacePool.switching.value"
      :canvas-to-viewport-point="canvasToViewportPoint"
      :empty="initialEmpty"
      :navigation-enabled="hasCanvasObjects"
      :relations="visibleRelations"
      :file-hover="imports.fileHover.value"
      v-bind="{
        ...(canvasError ? { error: canvasError } : {}),
        ...(imports.fileHoverPosition.value ? { fileHoverPosition: imports.fileHoverPosition.value } : {}),
      }"
      @dismiss-error="dismissError"
    />
  </section>
</template>
