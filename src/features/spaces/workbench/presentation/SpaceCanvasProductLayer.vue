<script setup lang="ts">
import { FolderInput, Star } from "@lucide/vue";
import { ToolbarButton } from "reka-ui";
import { computed, defineAsyncComponent, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import { useCanvasToolStore } from "../../canvas/host/canvas-tool-store";
import { selectedContentNodes } from "../../canvas/host/presentation/selection/selection-product-state";
import { useCanvasSelectionProjection } from "../../canvas/host/use-canvas-selection-projection";
import SpaceCanvasMinimap from "../../canvas/minimap/presentation/SpaceCanvasMinimap.vue";
import { useCanvasGeneratorStore } from "../../derivation/generators/generator-store";
import { useSelectionDerivations } from "../../derivation/selection/use-selection-derivations";
import { selectInboxTriageCandidates } from "../../model/inbox-triage/triage-suggestions";
import type { SpaceRelation } from "../../model/relations/relation";
import SpaceCanvasSceneControls from "../../scenes/presentation/SpaceCanvasSceneControls.vue";
import { getCanvasEditorSession } from "../../session/canvas/editor-session";
import { useSpaceStore } from "../../session/space-store";
import { canvasSelectionGap } from "./selection/canvas-selection-gap";
import SpaceCanvasRelationBar from "./selection/SpaceCanvasRelationBar.vue";
import SpaceCanvasSelectionAnchor from "./selection/SpaceCanvasSelectionAnchor.vue";
import SpaceCanvasSelectionBar from "./selection/SpaceCanvasSelectionBar.vue";
import { useSelectionSurfaceState } from "./selection/use-selection-surface-state";
import SpaceCanvasBackgroundControl from "./SpaceCanvasBackgroundControl.vue";
import SpaceCanvasFeedback from "./SpaceCanvasFeedback.vue";
import SpaceCanvasFocusBadge from "./SpaceCanvasFocusBadge.vue";
import SpaceCanvasToolbar from "./SpaceCanvasToolbar.vue";
import SpaceCanvasViewControls from "./SpaceCanvasViewControls.vue";
import { useCanvasChromeRects } from "./use-canvas-chrome-rects";

const props = withDefaults(
  defineProps<{
    canvasToViewportPoint(point: { x: number; y: number }): { x: number; y: number };
    empty: boolean;
    navigationEnabled: boolean;
    relations: readonly SpaceRelation[];
    leftInsetPx?: number;
    error?: string;
    fileHover: boolean;
    fileHoverPosition?: { x: number; y: number };
  }>(),
  { leftInsetPx: 0 },
);

const store = useSpaceStore();
const tools = useCanvasToolStore();
const SpaceSearchWorkbench = defineAsyncComponent(
  () => import("../../search/presentation/SpaceSearchWorkbench.vue"),
);
const SpaceInboxTriageDialog = defineAsyncComponent(() => import("./SpaceInboxTriageDialog.vue"));
const triageOpen = shallowRef(false);
const showInboxTriage = computed(
  () =>
    store.activeSpace?.kind === "inbox" &&
    selectInboxTriageCandidates(store.nodes).length > 0 &&
    !store.loading,
);

const { t } = useI18n();
const editorSession = getCanvasEditorSession();
const {
  angleNodeId,
  speechOperation,
  selectionKey,
  kind: selectionSurfaceKind,
  showActions: showSelectionActions,
} = useSelectionSurfaceState();
const scenesCollapsed = shallowRef(false);
const { selection, selectedNodes } = useCanvasSelectionProjection(() => store.nodes);
const selectedContent = computed(() =>
  selectedContentNodes(
    store.nodes,
    selection.value.nodeIds,
    selection.value.structureNodeIds,
    store.editSnapshot,
  ),
);
const derivations = useSelectionDerivations(selectedContent);
const generators = useCanvasGeneratorStore();
const emit = defineEmits<{ dismissError: [] }>();
const safeArea = computed(() => ({
  top: 8,
  right: 16,
  bottom: 8,
  left: 16 + Math.max(0, props.leftInsetPx),
}));
const topChromeStyle = computed(() => ({
  left: `calc(50% + (var(--workspace-leading-edge, 0px) - var(--workspace-trailing-edge, 0px)) / 2 + ${Math.round(Math.max(0, props.leftInsetPx) / 2)}px)`,
}));
const leftChromeStyle = computed(() => ({
  left: `calc(var(--workspace-leading-edge, 0px) + ${Math.round(Math.max(0, props.leftInsetPx)) + 4}px)`,
}));
const focusChromeStyle = computed(() => ({
  left: `calc(var(--workspace-leading-edge, 0px) + ${Math.round(Math.max(0, props.leftInsetPx)) + 16}px)`,
}));
const minimapChromeStyle = {
  right: "calc(var(--workspace-trailing-edge, 0px) + 4px)",
};
const { chromeRects, hostSize } = useCanvasChromeRects();
const singleCanvasObjectSelected = computed(
  () =>
    editorSession.selection.value.nodeIds.length + editorSession.selection.value.structureNodeIds.length ===
    1,
);
const selectionBarGap = computed(() => {
  const hasGroup = store.editSnapshot.structure.some(
    ({ id, kind }) => kind === "group" && editorSession.selection.value.structureNodeIds.includes(id),
  );
  const singleNode = selectedNodes.value.length === 1 ? selectedNodes.value[0] : undefined;
  return canvasSelectionGap({
    node: singleNode,
    hasGroup,
    bounds: editorSession.selection.value.bounds,
    zoom: editorSession.zoom.value,
  });
});
</script>
<template>
  <div ref="chromeRoot" class="pointer-events-none absolute inset-0 z-30 overflow-hidden">
    <div ref="topChrome" class="pointer-events-auto absolute top-4 -translate-x-1/2" :style="topChromeStyle">
      <SpaceCanvasToolbar :navigation-enabled="navigationEnabled">
        <template v-if="showInboxTriage" #trailing>
          <ToolbarButton as-child>
            <UiIconButton
              :label="t('spaces.inboxTriage.suggestButton')"
              :active="triageOpen"
              tooltip
              tooltip-side="bottom"
              size="sm"
              data-testid="inbox-triage-trigger"
              class="data-[active=true]:bg-surface-selected data-[active=true]:text-fg-accent"
              @click="triageOpen = true"
            >
              <FolderInput class="size-3.5" :stroke-width="1.6" />
            </UiIconButton>
          </ToolbarButton>
        </template>
      </SpaceCanvasToolbar>
    </div>
    <div
      v-if="store.canvasFocusIds.length"
      ref="focusChrome"
      class="pointer-events-auto absolute top-14"
      :style="focusChromeStyle"
    >
      <SpaceCanvasFocusBadge :count="store.canvasFocusIds.length" @exit="store.clearCanvasFocus" />
    </div>
    <div
      ref="viewChrome"
      class="pointer-events-auto absolute bottom-1 flex h-6 items-center overflow-hidden rounded-md border border-stroke-strong bg-surface-canvas"
      :style="leftChromeStyle"
    >
      <template v-if="navigationEnabled">
        <SpaceCanvasViewControls />
        <Transition
          enter-active-class="overflow-hidden transition-[width,opacity,transform] duration-220 ease-standard motion-reduce:transition-none"
          enter-from-class="w-0 -translate-x-1 opacity-0"
          leave-active-class="overflow-hidden transition-[width,opacity,transform] duration-150 ease-standard motion-reduce:transition-none"
          leave-to-class="w-0 -translate-x-1 opacity-0"
        >
          <div
            v-if="!scenesCollapsed"
            class="flex h-full w-17 shrink-0 items-center overflow-hidden border-l border-stroke-strong bg-surface-control px-0.5"
          >
            <SpaceCanvasSceneControls />
          </div>
        </Transition>
        <div class="flex h-full shrink-0 items-center border-l border-stroke-strong px-0.5">
          <UiIconButton
            :label="t(scenesCollapsed ? 'spaces.scenes.expand' : 'spaces.scenes.collapse')"
            tooltip
            size="sm"
            class="size-5 rounded-sm text-fg-secondary hover:bg-surface-control-hover hover:text-fg-primary"
            @click="scenesCollapsed = !scenesCollapsed"
          >
            <Star class="size-3" :stroke-width="1.55" />
          </UiIconButton>
        </div>
      </template>
      <div
        class="flex h-full shrink-0 items-center px-0.5"
        :class="navigationEnabled && 'border-l border-stroke-strong'"
      >
        <SpaceCanvasBackgroundControl />
      </div>
    </div>
    <div ref="minimapChrome" class="pointer-events-none absolute bottom-1" :style="minimapChromeStyle">
      <SpaceCanvasMinimap
        :navigation-enabled="navigationEnabled"
        :host-size="hostSize"
        :relations="relations"
      />
    </div>
    <SpaceCanvasSelectionAnchor
      v-if="
        tools.tool === 'select' &&
        showSelectionActions &&
        !generators.active &&
        !editorSession.directManipulation.value
      "
      :bounds="editorSession.selection.value.bounds"
      :canvas-to-viewport-point="canvasToViewportPoint"
      :safe-area="safeArea"
      :reserved="chromeRects"
      :selection-key="selectionKey"
      :kind="selectionSurfaceKind"
      :gap="
        selectionSurfaceKind === 'actions'
          ? singleCanvasObjectSelected
            ? selectionBarGap
            : Math.max(34, selectionBarGap)
          : 12
      "
      v-slot="{ availableWidth, availableHeight }"
    >
      <SpaceCanvasRelationBar v-if="editorSession.selection.value.relationIds.length === 1" />
      <SpaceCanvasSelectionBar
        v-else-if="
          editorSession.selection.value.nodeIds.length ||
          editorSession.selection.value.structureNodeIds.length
        "
        :derivations="derivations.decisions.value"
        :available-width="availableWidth"
        :available-height="availableHeight"
        v-model:speech-operation="speechOperation"
        :angle-node-id="angleNodeId"
        @update:angle-node-id="angleNodeId = $event"
        @invoke-derivation="derivations.run"
      />
    </SpaceCanvasSelectionAnchor>
    <SpaceCanvasFeedback
      :empty="empty"
      :file-hover="fileHover"
      :error="error"
      :file-hover-position="fileHoverPosition"
      @dismiss-error="emit('dismissError')"
    />
    <SpaceSearchWorkbench v-if="store.findOpen" v-model:open="store.findOpen" initial-scope="space" />
    <SpaceInboxTriageDialog v-if="triageOpen" v-model:open="triageOpen" />
  </div>
</template>
