<script setup lang="ts">
import { computed, provide, useTemplateRef, watch } from "vue";

import { usePreferencesStore } from "../../../../foundation/preferences/preferences-store";
import { overlayScopeVisibleKey } from "../../../../shared/contracts/overlay-scope-visibility";
import type { CanvasSceneInput } from "../../canvas/core/contracts/canvas-surface";
import { useCanvasToolStore } from "../../canvas/host/canvas-tool-store";
import { useNodeOperationGate } from "../../canvas/host/use-node-operation-gate";
import CanvasSurfaceHost from "../../canvas/konva/host/CanvasSurfaceHost.vue";
import { useCanvasGeneratorStore } from "../../derivation/generators/generator-store";
import SpaceCanvasGeneratorOverlay from "../../derivation/generators/presentation/SpaceCanvasGeneratorOverlay.vue";
import SpaceCanvasGenerators from "../../derivation/generators/presentation/SpaceCanvasGenerators.vue";
import { useSpaceCanvasImports } from "../../ingestion/files/presentation/use-space-canvas-imports";
import { useSourceUpdateCounts } from "../../knowledge/use-source-updates";
import { createCanvasSelectionActions } from "../../session/actions/canvas-selection-actions";
import {
  currentCanvasEditor,
  getCanvasEditorSession,
  updateCanvasDirectManipulationProjection,
} from "../../session/canvas/editor-session";
import { isSpaceNodeOpenable, openSpaceNode } from "../../session/canvas/selection-actions";
import { classifyReadableSource } from "../../session/source-reader-target";
import { useSpaceStore } from "../../session/space-store";
import { createCanvasContentLayoutCoordinator } from "./canvas-content-layout-coordinator";
import { createCanvasNodeContentPersistence } from "./canvas-node-content-persistence";
import { provideCanvasSpaceContext } from "./canvas-space-context";
import SpaceCanvasNodeContent from "./nodes/SpaceCanvasNodeContent.vue";
import { createSpaceCanvasEvents } from "./space-canvas-events";
import SpaceCanvasProductLayer from "./SpaceCanvasProductLayer.vue";
import { useCanvasContentLayoutSession } from "./use-canvas-content-layout-session";
import { useCanvasLiveOverlayNodeIds } from "./use-canvas-live-overlay-node-ids";
import { useCanvasNavigationRequests } from "./use-canvas-navigation-requests";
import { useCanvasTextCreation } from "./use-canvas-text-creation";
import { useSpaceCanvasLifecycle } from "./use-space-canvas-lifecycle";
import { useVisibleCanvasContent } from "./use-visible-canvas-content";

const props = withDefaults(
  defineProps<{
    renderingEnabled: boolean;
    leftInsetPx?: number;
  }>(),
  { leftInsetPx: 0 },
);

const store = useSpaceStore();
const effectiveRenderingEnabled = computed(() => props.renderingEnabled && !store.loading);
provide(overlayScopeVisibleKey, effectiveRenderingEnabled);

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
const liveOverlayNodeIds = useCanvasLiveOverlayNodeIds(() => store.activeSpaceId ?? undefined);
const sceneInput = computed<CanvasSceneInput>(() => ({
  editSnapshot: store.editSnapshot,
  nodes: store.nodes,
  relations: visibleRelations.value,
  sourceUpdateCounts: sourceUpdateCounts.value,
  liveOverlayNodeIds: liveOverlayNodeIds.value,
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

provideCanvasSpaceContext({
  spaceId,
  active: effectiveRenderingEnabled,
  nodeById: computed(() => store.nodeById),
  uniqueNodeByTitleNorm: computed(() => store.uniqueNodeByTitleNorm),
  resolvedTitleSet: computed(() => store.resolvedTitleSet),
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
  else store.openSourceReader({ nodeId, pane: classifyReadableSource(node.data) ? "read" : "info" });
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

const backgroundConfig = computed(() => ({
  backgroundPattern: store.backgroundPattern ?? preferences.canvas.backgroundPattern,
}));
const persistence = computed(() => store.spacePersistence(spaceId.value));
</script>

<template>
  <section
    :inert="!renderingEnabled"
    ref="canvasRoot"
    class="relative h-full min-h-0 overflow-hidden bg-surface-canvas select-none"
    :class="!renderingEnabled && 'pointer-events-none'"
    @pointerdown.capture="generators.release($event.target)"
  >
    <div
      v-if="lifecycle.error.value && !editorSession.activeEditor.value"
      class="pointer-events-none absolute inset-0 z-20 grid place-items-center p-6 text-fg-secondary"
    >
      <p class="max-w-md text-center text-body-lg">{{ lifecycle.error.value }}</p>
    </div>
    <CanvasSurfaceHost
      :background="backgroundConfig"
      :rendering-enabled="effectiveRenderingEnabled"
      :events="canvasEvents"
      :persistence="persistence"
      :ensure-persisted="store.ensureActiveSpacePersisted"
      :import-json-canvas="store.importJsonCanvas"
      :focus-node-ids="store.canvasFocusIds"
      :group-scope-path="store.groupScopePath"
      :interaction-enabled="effectiveRenderingEnabled && !editorSession.transitioning.value"
      :navigation-enabled="hasCanvasObjects"
      :can-commit-canvas-gestures="canCommitCanvasGestures"
      :tool="tools.tool"
      :space-id="spaceId"
      :scene-input="sceneInput"
      :exchange-relations="store.relations"
      :initial-view-state="store.canvasViewState"
      :loading="store.loading"
      @exchange-ready="lifecycle.attachExchange"
    >
      <template #node-content="{ interactive, layout, node, previewPolicy }">
        <SpaceCanvasNodeContent
          :layout="layout"
          :node="node"
          :preview-policy="previewPolicy"
          :interactive="interactive"
          :persist="persistNodeContent"
          :fit-content-height="contentLayout.fit"
        />
      </template>
      <template #world>
        <SpaceCanvasGenerators />
      </template>
      <template #world-screen>
        <SpaceCanvasGeneratorOverlay />
      </template>
    </CanvasSurfaceHost>
    <SpaceCanvasProductLayer
      v-if="
        effectiveRenderingEnabled && editorSession.activeEditor.value && !editorSession.transitioning.value
      "
      :canvas-to-viewport-point="canvasToViewportPoint"
      :empty="initialEmpty"
      :navigation-enabled="hasCanvasObjects"
      :relations="visibleRelations"
      :left-inset-px="leftInsetPx"
      :file-hover="imports.fileHover.value"
      v-bind="{
        ...(canvasError ? { error: canvasError } : {}),
        ...(imports.fileHoverPosition.value ? { fileHoverPosition: imports.fileHoverPosition.value } : {}),
      }"
      @dismiss-error="dismissError"
    />
  </section>
</template>
