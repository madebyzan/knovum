<script setup lang="ts">
import type Konva from "konva";
import { onScopeDispose, useTemplateRef, watch } from "vue";
import { Arrow as KonvaArrow, type VueKonvaRef } from "vue-konva/core";
// oxlint-disable-next-line import/no-unassigned-import
import "konva/lib/shapes/Arrow";

import type { CanvasPalette } from "../../host/use-canvas-palette";
import type { CanvasConnectorDraft } from "../interaction/connector-gesture-controller";
import type { CanvasDragChannel, CanvasDragTranslation } from "../interaction/drag-translation";
import type { CanvasSceneRelation } from "../scene/canvas-scene";
import { canvasFocusRelationOpacity } from "../scene/focus-dimming";
import { draftRelationPath, type CanvasRelationPath } from "../scene/relation-path";
import { KonvaCanvasLayer } from "./canvas-render-layer";
import CanvasRelationShape from "./CanvasRelationShape.vue";

const RELATIONS_LAYER_CONFIG = {
  id: "canvas-relations-layer",
  perfectDrawEnabled: false,
  listening: true,
} as const;

const props = defineProps<{
  interactive: boolean;
  connectorDraft: CanvasConnectorDraft | undefined;
  dragChannel?: CanvasDragChannel | undefined;
  palette: CanvasPalette;
  relations: readonly CanvasSceneRelation[];
  relationPreviewById: ReadonlyMap<string, CanvasSceneRelation>;
  focusNodeIds: ReadonlySet<string>;
  selectedNodeIds: ReadonlySet<string>;
  selectedRelationIds: ReadonlySet<string>;
  zoom: number;
}>();

interface RelationNodes {
  arrow?: Konva.Arrow;
  label?: Konva.Group;
}

function translateRelationGeometry(
  relation: CanvasSceneRelation,
  moving: { source: boolean; target: boolean },
  delta: { dx: number; dy: number },
): { points: CanvasRelationPath; midpoint: { x: number; y: number } } {
  const [x0, y0, cx0, cy0, cx1, cy1, x1, y1] = relation.points;
  const sdx = moving.source ? delta.dx : 0;
  const sdy = moving.source ? delta.dy : 0;
  const tdx = moving.target ? delta.dx : 0;
  const tdy = moving.target ? delta.dy : 0;
  const mdx = moving.source && moving.target ? delta.dx : delta.dx / 2;
  const mdy = moving.source && moving.target ? delta.dy : delta.dy / 2;
  return {
    points: [x0 + sdx, y0 + sdy, cx0 + sdx, cy0 + sdy, cx1 + tdx, cy1 + tdy, x1 + tdx, y1 + tdy],
    midpoint: { x: relation.midpoint.x + mdx, y: relation.midpoint.y + mdy },
  };
}

function collectRelationNodes(layer: Konva.Layer): Map<string, RelationNodes> {
  const map = new Map<string, RelationNodes>();
  for (const child of layer.getChildren()) {
    const id = (child as Konva.Node).getAttr("relationId") as string | undefined;
    if (!id) continue;
    const entry = map.get(id) ?? {};
    if (child.name() === "canvas-relation-arrow") entry.arrow = child as Konva.Arrow;
    else if (child.name() === "canvas-relation-label") entry.label = child as Konva.Group;
    map.set(id, entry);
  }
  return map;
}

function relationOpacity(relation: CanvasSceneRelation) {
  return canvasFocusRelationOpacity(relation, {
    focusNodeIds: props.focusNodeIds,
    highlightedNodeIds: props.selectedNodeIds,
    selected: props.selectedRelationIds.has(relation.key),
  });
}
const emit = defineEmits<{ pointerDown: [relationIds: readonly string[], event: PointerEvent] }>();
const relationsLayer = useTemplateRef<VueKonvaRef<Konva.Layer>>("relationsLayer");
const offsetRelationIds = new Set<string>();

function syncRelationsCanvas() {
  const canvas = relationsLayer.value?.getNode().getNativeCanvasElement();
  if (!canvas) return;
  // Sits above DOM node cards (z-17) and dragLayer (z-18) so curves are never occluded, while
  // staying below Konva selection/connector handles (z-20) and world overlays (sibling z-25).
  canvas.style.zIndex = "19";
  canvas.style.pointerEvents = "none";
}

function resolveRelationDragEndpoints(base: CanvasSceneRelation, drag: CanvasDragTranslation | undefined) {
  if (!drag || (drag.dx === 0 && drag.dy === 0)) return { source: false, target: false, active: false };
  const source = drag.nodeIds.has(base.sourceNodeId);
  const target = drag.nodeIds.has(base.targetNodeId);
  return { source, target, active: source || target };
}

function applyDragToRelation(
  base: CanvasSceneRelation,
  nodes: RelationNodes | undefined,
  drag: CanvasDragTranslation | undefined,
): boolean {
  const { source, target, active } = resolveRelationDragEndpoints(base, drag);
  if (!active && !offsetRelationIds.has(base.id)) return false;
  if (active) offsetRelationIds.add(base.id);
  else offsetRelationIds.delete(base.id);
  if (!nodes) return false;
  const next = active
    ? translateRelationGeometry(base, { source, target }, drag!)
    : { points: base.points, midpoint: base.midpoint };
  nodes.arrow?.points([...next.points]);
  nodes.label?.position(next.midpoint);
  return true;
}

function applyDragFrame(drag: CanvasDragTranslation | undefined) {
  const layer = relationsLayer.value?.getNode();
  if (!layer) return;
  const nodesById = collectRelationNodes(layer);
  let dirty = false;
  for (const rel of props.relations) {
    const base = props.relationPreviewById.get(rel.id) ?? rel;
    if (applyDragToRelation(base, nodesById.get(base.id), drag)) dirty = true;
  }
  if (dirty) layer.drawScene();
}

let stopObservingDrag: (() => void) | undefined;
watch(relationsLayer, syncRelationsCanvas, { flush: "post", immediate: true });
watch(
  () => props.dragChannel,
  (channel) => {
    stopObservingDrag?.();
    stopObservingDrag = undefined;
    applyDragFrame(undefined);
    if (!channel) return;
    stopObservingDrag = channel.observe(applyDragFrame);
    const current = channel.get();
    if (current) applyDragFrame(current);
  },
  { immediate: true, flush: "post" },
);
watch(
  [() => props.relations, () => props.relationPreviewById, () => props.connectorDraft],
  () => {
    const current = props.dragChannel?.get();
    if (current) applyDragFrame(current);
    relationsLayer.value?.getNode().drawScene();
  },
  { flush: "post" },
);
onScopeDispose(() => {
  stopObservingDrag?.();
  stopObservingDrag = undefined;
});
</script>

<template>
  <KonvaCanvasLayer
    v-if="relations.length > 0 || Boolean(connectorDraft)"
    ref="relationsLayer"
    :config="RELATIONS_LAYER_CONFIG"
  >
    <CanvasRelationShape
      v-for="relation in relations"
      :key="relation.key"
      :source-relation="relation"
      :palette="palette"
      :relation-preview-by-id="relationPreviewById"
      :opacity="relationOpacity(relation)"
      :selected="selectedRelationIds.has(relation.key)"
      :zoom="zoom"
      @pointer-down="(relationIds, event) => interactive && emit('pointerDown', relationIds, event)"
    />
    <KonvaArrow
      v-if="connectorDraft"
      :config="{
        points: draftRelationPath({
          from: connectorDraft.from,
          fromSide: connectorDraft.sourceSide,
          to: connectorDraft.to,
          toSide: connectorDraft.target?.side,
        }),
        bezier: true,
        stroke: palette.accent,
        fill: palette.accent,
        strokeWidth: 1.5 / zoom,
        pointerLength: 7 / zoom,
        pointerWidth: 6 / zoom,
        lineCap: 'round',
        lineJoin: 'round',
        dash: connectorDraft.target ? undefined : [5 / zoom, 4 / zoom],
        listening: false,
      }"
    />
  </KonvaCanvasLayer>
</template>
