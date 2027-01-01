<script setup lang="ts">
import { computed } from "vue";
import { Stage as KonvaStage } from "vue-konva/core";

import type { CanvasNodeContentSlotProps, CanvasSurfaceProps } from "../core/contracts/canvas-surface";
import type { CanvasDocumentV1 } from "../core/schema/document";
import CanvasDomOverlay from "./rendering/CanvasDomOverlay.vue";
import CanvasGridSurface from "./rendering/CanvasGridSurface.vue";
import CanvasMarquee from "./rendering/CanvasMarquee.vue";
import CanvasSceneLayers from "./rendering/CanvasSceneLayers.vue";
import CanvasSectionCandidateFeedback from "./rendering/CanvasSectionCandidateFeedback.vue";
import CanvasStructureEditingLayers from "./rendering/CanvasStructureEditingLayers.vue";
import CanvasStructureHud from "./rendering/CanvasStructureHud.vue";
import CanvasStructureSectionsLayer from "./rendering/CanvasStructureSectionsLayer.vue";
import CanvasWorldOverlay from "./rendering/CanvasWorldOverlay.vue";
import { canvasFocusLitSectionIds } from "./scene/focus-dimming";
import { useCanvasInteractionModes } from "./use-canvas-interaction-modes";
import { useKonvaCanvasRuntime } from "./use-konva-canvas-runtime";

const props = defineProps<CanvasSurfaceProps>();
const emit = defineEmits<{ documentChange: [document: CanvasDocumentV1] }>();
defineSlots<{
  "node-content"(props: CanvasNodeContentSlotProps): unknown;
  world(): unknown;
  "world-screen"(): unknown;
}>();
const runtime = useKonvaCanvasRuntime(props, (document) => emit("documentChange", document));
const { interactive, selectionChromeVisible, contentInteractionEnabled, cursorClass } =
  useCanvasInteractionModes(props, runtime);
const focusNodeIdSet = computed(() => new Set(props.focusNodeIds));
const focusActive = computed(() => focusNodeIdSet.value.size > 0);
const litSectionIds = computed(() =>
  canvasFocusLitSectionIds(
    focusNodeIdSet.value,
    runtime.selection.nodeIds.value,
    runtime.selection.structureNodeIds.value,
    runtime.structure.structureIndex.value,
  ),
);
const stageConfig = computed(() => ({
  listening: true,
  width: runtime.viewport.surface.width,
  height: runtime.viewport.surface.height,
}));
defineExpose({ flushViewport: runtime.viewport.flushViewport });
</script>

<template>
  <div
    ref="host"
    data-space-thumbnail-source
    data-editing-surface
    class="relative h-full min-h-0 w-full overflow-hidden outline-none"
    :class="cursorClass"
    tabindex="0"
    @contextmenu="interactionEnabled && runtime.contextMenu.pointer($event)"
    @keydown="
      interactionEnabled && !runtime.contextMenu.keyboard($event) && runtime.viewport.pressSpaceKey($event)
    "
  >
    <CanvasGridSurface
      v-if="background.backgroundPattern !== 'none'"
      :camera="runtime.viewport.camera"
      :palette="runtime.palette.value"
      :pattern="background.backgroundPattern"
      :surface="runtime.viewport.surface"
      :zoom="runtime.viewport.zoom.value"
    />
    <!--
    The stage transform and drag translation are written imperatively via `camera` and `dragChannel`,
    never bound reactively here: per-frame reactive props would re-render this whole subtree on every
    pan or drag frame and cause Vue to overwrite GPU-composited transforms on DOM cards.
    Keeping `listening: true` avoids forcing Konva to rebuild all layer hit graphs when toggling interaction.
    -->
    <KonvaStage
      ref="stage"
      :config="stageConfig"
      @pointerdown="interactionEnabled && canCommitCanvasGestures && runtime.pointer.pointerDown($event)"
      @dblclick="interactionEnabled && canCommitCanvasGestures && runtime.pointer.doubleClick($event)"
      @pointermove="interactionEnabled && canCommitCanvasGestures && runtime.connectors.pointerMove($event)"
      @pointercancel="runtime.pointer.pointerCancel($event.evt)"
      @pointerup="interactionEnabled && canCommitCanvasGestures && runtime.connectors.pointerUp($event)"
      @wheel="interactionEnabled && runtime.viewport.wheel($event)"
    >
      <CanvasStructureSectionsLayer
        :palette="runtime.palette.value"
        :sections="runtime.visibility.visibleSections.value"
        :drag-channel="runtime.structureGestures.dragChannel"
        :focus-active="focusActive"
        :lit-section-ids="litSectionIds"
        @error="events.onError"
      />
      <CanvasSceneLayers
        :space-id="spaceId"
        :interactive="interactive"
        :rendering-enabled="renderingEnabled"
        :selection-chrome-visible="selectionChromeVisible"
        :connector-draft="runtime.connectors.draft.value"
        :drag-channel="runtime.structureGestures.dragChannel"
        :feedback="runtime.feedback.value"
        :palette="runtime.palette.value"
        :layout-preview-by-node-id="runtime.scenePreview.layoutByNodeId"
        :relation-preview-by-id="runtime.scenePreview.relationById"
        :scene="runtime.scene.value"
        :focus-node-ids="focusNodeIdSet"
        :selected-node-ids="runtime.selection.nodeIds.value"
        :selected-relation-ids="runtime.visibility.selectedRelationIds.value"
        :transform-policy="runtime.transformPolicy.value"
        :zoom="runtime.viewport.zoom.value"
        v-bind="runtime.stage.value ? { stage: runtime.stage.value } : {}"
        :visible-node-ids="runtime.visibility.visibleNodeIds.value"
        :content-node-ids="runtime.visibility.visibleContentNodeIds.value"
        :target-content-node-ids="runtime.visibility.targetContentNodeIds.value"
        :dom-required-ids="runtime.structure.domRequiredIds.value"
        :visible-relation-ids="runtime.visibility.visibleRelationIds.value"
        :panning="runtime.viewport.panning.value"
        @activate="runtime.activateNode"
        @connector-start="runtime.connectors.begin"
        @pointer-down="runtime.pointer.nodePointerDown"
        @relation-pointer-down="runtime.selection.selectRelation"
        @resize-snap="runtime.gestures.controller.updateResizeGuides"
        @transform="runtime.gestures.controller.previewTransform($event)"
        @transform-end="runtime.finishTransform"
        @transform-start="runtime.gestures.beginTransform()"
      />
      <CanvasSectionCandidateFeedback
        :bounds="runtime.sectionCandidateBounds.value"
        :palette="runtime.palette.value"
        :zoom="runtime.viewport.zoom.value"
      />
      <CanvasStructureEditingLayers
        :runtime="runtime"
        :interactive="interactive"
        :selection-chrome-visible="selectionChromeVisible"
        :focus-active="focusActive"
        :lit-section-ids="litSectionIds"
      />
      <CanvasMarquee
        layer-id="canvas-marquee-layer"
        :bounds="runtime.selection.marqueeRect.value"
        :palette="runtime.palette.value"
        :zoom="runtime.viewport.zoom.value"
      />
      <CanvasMarquee
        layer-id="canvas-section-draft-layer"
        :bounds="runtime.pointer.sectionDraft.value"
        :palette="runtime.palette.value"
        :zoom="runtime.viewport.zoom.value"
      />
    </KonvaStage>
    <Teleport v-if="runtime.stage.value" :to="runtime.stage.value.getContent()">
      <CanvasDomOverlay
        :space-id="spaceId"
        :camera="runtime.viewport.camera"
        :rendering-enabled="renderingEnabled"
        :interaction-enabled="contentInteractionEnabled"
        :interactive-node-id="interactionEnabled ? runtime.interactiveNodeId.value : undefined"
        :layout-preview-by-node-id="runtime.scenePreview.layoutByNodeId"
        :drag-channel="runtime.structureGestures.dragChannel"
        :scene="runtime.scene.value"
        :visible-node-ids="runtime.visibility.visibleContentNodeIds.value"
        :focus-node-ids="focusNodeIdSet"
        :selected-node-ids="runtime.selection.nodeIds.value"
        :derived-output-count-by-node-id="runtime.structure.derivedOutputCountByNodeId.value"
        :source-update-count-by-node-id="sceneInput.sourceUpdateCounts"
        :zoom="runtime.viewport.zoom.value"
        :panning="runtime.viewport.panning.value"
      >
        <template #default="content">
          <slot name="node-content" v-bind="content" />
        </template>
      </CanvasDomOverlay>
    </Teleport>
    <CanvasWorldOverlay
      :camera="runtime.viewport.camera"
      :rendering-enabled="renderingEnabled"
      :stage-content="runtime.stage.value?.getContent()"
      :panning="runtime.viewport.panning.value"
    >
      <slot name="world" />
      <template #screen>
        <slot name="world-screen" />
      </template>
    </CanvasWorldOverlay>
    <CanvasStructureHud
      :camera="runtime.viewport.camera"
      :group-scope-titles="runtime.structure.groupScopeTitles.value"
      :rename-target="runtime.structureInteractions.renameTarget.value"
      :rename-error="runtime.structureInteractions.renameError.value"
      :zoom="runtime.viewport.zoom.value"
      @back="runtime.structureInteractions.exitGroup"
      @cancel-rename="runtime.structureInteractions.cancelRename"
      @save-rename="runtime.structureInteractions.commitRename"
    />
  </div>
</template>

<style scoped>
[data-thumbnail-capturing] :deep([data-thumbnail-exclude]) {
  visibility: hidden;
}
</style>
