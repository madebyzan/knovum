<script setup lang="ts">
import { Map as MapIcon, Minimize2 } from "@lucide/vue";
import { useDevicePixelRatio } from "@vueuse/core";
import { computed, onScopeDispose, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import UiIconButton from "../../../../../shared/ui/UiIconButton.vue";
import type { SpaceRelation } from "../../../model/relations/relation";
import { SPACE_COMMAND_SHORTCUTS } from "../../../model/space-command-shortcuts";
import type { WorldBounds } from "../../../model/structure/world-bounds";
import { getCanvasEditorSession } from "../../../session/canvas/editor-session";
import { useSpaceStore } from "../../../session/space-store";
import type { CanvasViewport } from "../../core/contracts/canvas-editor-port";
import { useCanvasPalette } from "../../host/use-canvas-palette";
import { projectMinimapScene } from "../minimap-scene";
import {
  computeMinimapTransform,
  computeMinimapViewport,
  isPointInMinimapRect,
  MINIMAP_DIMENSIONS,
  type MinimapViewportProjection,
} from "../minimap-transform";
import { resolveMinimapVisibility } from "../minimap-visibility";
import { useMinimapCanvasPaint } from "./use-minimap-canvas-paint";
import { useMinimapNavigation } from "./use-minimap-navigation";

const props = defineProps<{
  navigationEnabled: boolean;
  hostSize: { readonly width: number; readonly height: number };
  relations: readonly SpaceRelation[];
}>();

const COLLAPSED_SIZE_PX = 24;

const { t } = useI18n();
const store = useSpaceStore();
const editorSession = getCanvasEditorSession();
const palette = useCanvasPalette();
const { pixelRatio } = useDevicePixelRatio();
const canvasEl = useTemplateRef<HTMLCanvasElement>("canvasEl");
const surface = useTemplateRef<HTMLElement>("surface");
const viewportBoxEl = useTemplateRef<HTMLElement>("viewportBoxEl");
const offscreenBeaconEl = useTemplateRef<HTMLElement>("offscreenBeaconEl");
const hoveringViewport = shallowRef(false);
let liveViewportProjection: MinimapViewportProjection | undefined;

const hasCanvasContent = computed(() => store.editSnapshot.structure.length > 0);
const scene = computed(() => {
  if (!props.navigationEnabled || !store.minimapOpen) return undefined;
  return projectMinimapScene({
    snapshot: store.editSnapshot,
    nodes: store.nodes,
    relations: props.relations,
    selectedNodeIds: new Set(editorSession.selection.value.nodeIds),
    selectedStructureNodeIds: new Set(editorSession.selection.value.structureNodeIds),
    focusNodeIds: new Set(store.canvasFocusIds),
  });
});

const transform = computed(() =>
  scene.value?.contentBounds
    ? computeMinimapTransform(scene.value.contentBounds, MINIMAP_DIMENSIONS, props.hostSize)
    : undefined,
);
const navigationTargets = computed<readonly WorldBounds[]>(() => {
  if (!scene.value) return [];
  return [
    ...scene.value.nodes.map((node) => ({
      left: node.x,
      top: node.y,
      right: node.x + node.width,
      bottom: node.y + node.height,
    })),
    ...scene.value.sections.map((section) => section.bounds),
  ];
});

const visibility = computed(() =>
  resolveMinimapVisibility({
    open: store.minimapOpen,
    navigationEnabled: props.navigationEnabled,
    hasContent: store.minimapOpen ? scene.value?.contentBounds !== undefined : hasCanvasContent.value,
    hostSize: props.hostSize,
    recordingDockOpen: store.audioRecordingTarget !== undefined,
  }),
);

watch(
  () => visibility.value.showPanel,
  (open) => {
    if (!open) {
      hoveringViewport.value = false;
      navigation.cancel();
    }
  },
);

const shellStyle = computed(() => ({
  width: `${visibility.value.showPanel ? MINIMAP_DIMENSIONS.width : COLLAPSED_SIZE_PX}px`,
  height: `${visibility.value.showPanel ? MINIMAP_DIMENSIONS.height : COLLAPSED_SIZE_PX}px`,
}));

function setElementVisible(element: HTMLElement | null, visible: boolean) {
  if (element) element.style.display = visible ? "" : "none";
}

let lastBoxWidth = "";
let lastBoxHeight = "";
function positionViewportBox(box: HTMLElement | null, rect: MinimapViewportProjection["rect"] | undefined) {
  setElementVisible(box, Boolean(rect));
  if (!box || !rect) return;
  box.style.transform = `translate3d(${rect.left}px, ${rect.top}px, 0)`;
  const width = `${rect.width}px`;
  const height = `${rect.height}px`;
  if (width !== lastBoxWidth) {
    lastBoxWidth = width;
    box.style.width = width;
  }
  if (height !== lastBoxHeight) {
    lastBoxHeight = height;
    box.style.height = height;
  }
}

function positionOffscreenBeacon(
  beacon: HTMLElement | null,
  indicator: MinimapViewportProjection["offscreenIndicator"],
) {
  setElementVisible(beacon, Boolean(indicator));
  if (!beacon || !indicator) return;
  beacon.style.transform = `translate3d(${indicator.x}px, ${indicator.y}px, 0) translate(-50%, -50%)`;
}

function applyViewportOverlay(viewport: CanvasViewport | undefined) {
  const box = viewportBoxEl.value;
  const beacon = offscreenBeaconEl.value;
  if (!visibility.value.showPanel || !viewport || !transform.value) {
    liveViewportProjection = undefined;
    setElementVisible(box, false);
    setElementVisible(beacon, false);
    return;
  }
  const projection = computeMinimapViewport(viewport, props.hostSize, transform.value);
  liveViewportProjection = projection;
  const visibleRect = projection.intersectsMap ? projection.rect : undefined;
  positionViewportBox(box, visibleRect);
  positionOffscreenBeacon(beacon, visibleRect ? undefined : projection.offscreenIndicator);
}

watch(
  [
    viewportBoxEl,
    offscreenBeaconEl,
    () => visibility.value.showPanel,
    transform,
    () => props.hostSize.width,
    () => props.hostSize.height,
  ],
  () => applyViewportOverlay(editorSession.getLiveViewport()),
  { flush: "post", immediate: true },
);
onScopeDispose(editorSession.observeViewportFrames(applyViewportOverlay));

const navigation = useMinimapNavigation({
  surface,
  editor: () => editorSession.activeEditor.value,
  viewport: () => editorSession.getLiveViewport(),
  hostSize: () => props.hostSize,
  transform: () => transform.value,
  viewportProjection: () => liveViewportProjection,
  targets: () => navigationTargets.value,
});

useMinimapCanvasPaint({
  canvas: canvasEl,
  showPanel: () => visibility.value.showPanel,
  scene,
  transform,
  palette,
  pixelRatio,
});

function updateHoverCursor(event: PointerEvent) {
  if (navigation.dragging.value) return;
  const rect = liveViewportProjection?.rect;
  const element = surface.value;
  if (!rect || !element || !liveViewportProjection?.intersectsMap) {
    hoveringViewport.value = false;
    return;
  }
  const bounds = element.getBoundingClientRect();
  hoveringViewport.value = isPointInMinimapRect(
    { x: event.clientX - bounds.left, y: event.clientY - bounds.top },
    rect,
  );
}

function onPointerMove(event: PointerEvent) {
  updateHoverCursor(event);
  navigation.onPointerMove(event);
}

function toggle() {
  store.minimapOpen = !store.minimapOpen;
}
</script>

<template>
  <div
    v-if="visibility.showToggle"
    class="group pointer-events-auto relative overflow-hidden border border-stroke-strong transition-[width,height,border-radius,background-color,box-shadow] duration-220 ease-standard select-none motion-reduce:transition-none"
    :class="
      visibility.showPanel
        ? 'rounded-lg bg-surface-overlay shadow-panel'
        : 'rounded-md bg-surface-canvas shadow-none'
    "
    :style="shellStyle"
  >
    <div
      class="absolute inset-0 grid place-items-center transition-[opacity,transform] duration-150 ease-standard motion-reduce:transition-none"
      :class="
        visibility.showPanel
          ? 'pointer-events-none scale-75 opacity-0'
          : 'pointer-events-auto scale-100 opacity-100 delay-75'
      "
      :aria-hidden="visibility.showPanel"
    >
      <UiIconButton
        :label="t('spaces.canvas.minimap.show')"
        :shortcut="SPACE_COMMAND_SHORTCUTS.toggleMinimap"
        :tabindex="visibility.showPanel ? -1 : 0"
        size="sm"
        class="size-5 rounded-sm focus-visible:ring-2 focus-visible:ring-stroke-focus focus-visible:outline-none focus-visible:ring-inset"
        @click="toggle"
      >
        <MapIcon class="size-3" :stroke-width="1.55" />
      </UiIconButton>
    </div>

    <Transition
      enter-active-class="transition-opacity duration-200 ease-standard motion-reduce:transition-none"
      enter-from-class="opacity-0"
      leave-active-class="pointer-events-none transition-opacity duration-150 ease-standard motion-reduce:transition-none"
      leave-to-class="opacity-0"
    >
      <div
        v-if="visibility.showPanel"
        ref="surface"
        class="absolute right-0 bottom-0 touch-none overflow-hidden"
        :class="
          navigation.dragging.value ? 'cursor-grabbing' : hoveringViewport ? 'cursor-grab' : 'cursor-pointer'
        "
        :style="{ width: `${MINIMAP_DIMENSIONS.width}px`, height: `${MINIMAP_DIMENSIONS.height}px` }"
        role="region"
        :aria-label="t('spaces.canvas.minimap.title')"
        @pointerdown.stop="navigation.onPointerDown"
        @pointermove="onPointerMove"
        @pointerleave="hoveringViewport = false"
        @pointerup="navigation.onPointerUp"
        @pointercancel="navigation.onPointerCancel"
        @wheel.stop="navigation.onWheel"
        @dblclick.stop="navigation.onDoubleClick"
        @contextmenu.prevent.stop
      >
        <canvas
          ref="canvasEl"
          :width="Math.round(MINIMAP_DIMENSIONS.width * pixelRatio)"
          :height="Math.round(MINIMAP_DIMENSIONS.height * pixelRatio)"
          class="pointer-events-none block size-full"
        />
        <div
          ref="viewportBoxEl"
          class="pointer-events-none absolute top-0 left-0 rounded-[3px] border-[1.5px] border-stroke-accent will-change-transform"
          :class="navigation.dragging.value ? 'bg-surface-accent/18' : 'bg-surface-accent/10'"
          style="display: none"
          :aria-label="t('spaces.canvas.minimap.viewport')"
        />
        <div
          ref="offscreenBeaconEl"
          class="pointer-events-none absolute top-0 left-0 size-2.5 rounded-full bg-surface-accent ring-2 ring-surface-canvas"
          style="display: none"
          :aria-label="t('spaces.canvas.minimap.viewport')"
        />
        <div class="absolute top-1 right-1" @pointerdown.stop @dblclick.stop>
          <UiIconButton
            :label="t('spaces.canvas.minimap.hide')"
            :shortcut="SPACE_COMMAND_SHORTCUTS.toggleMinimap"
            size="sm"
            class="size-5 rounded-sm bg-transparent text-fg-tertiary opacity-45 transition-[opacity,color,background-color] duration-150 ease-standard group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-surface-control-hover hover:text-fg-primary focus-visible:ring-2 focus-visible:ring-stroke-focus focus-visible:outline-none focus-visible:ring-inset active:bg-surface-control-pressed motion-reduce:transition-none"
            @click="toggle"
          >
            <Minimize2 class="size-3" :stroke-width="1.65" />
          </UiIconButton>
        </div>
      </div>
    </Transition>
  </div>
</template>
