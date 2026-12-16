import { shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

import type { StructureIndex } from "../../../model/structure/structure-index";
import type { CanvasRect, CanvasSelectionSnapshot } from "../../core/contracts/canvas-editor-port";
import { createCanvasSelectionSnapshot } from "../../core/document/canvas-selection-snapshot";
import type { CanvasNodeLayoutV1 } from "../../core/schema/document";
import { normalizeCanvasSelection } from "./normalize-selection";
import { useCanvasMarqueeSelection } from "./use-canvas-marquee-selection";
interface CanvasSelectionOptions {
  structureIndex: MaybeRefOrGetter<StructureIndex>;
  availableStructureNodeIds: MaybeRefOrGetter<ReadonlySet<string>>;
  layouts: MaybeRefOrGetter<readonly CanvasNodeLayoutV1[]>;
  relationBoundsById: MaybeRefOrGetter<ReadonlyMap<string, CanvasRect>>;
  structureBoundsById: MaybeRefOrGetter<ReadonlyMap<string, CanvasRect>>;
  sectionBounds: MaybeRefOrGetter<ReadonlyMap<string, CanvasRect>>;
  changed(selection: CanvasSelectionSnapshot): void;
  onEmptyStageCommit?(): void;
  structureSelectionForNode(nodeId: string): string | undefined;
}
export function useCanvasSelection(options: CanvasSelectionOptions) {
  const nodeIds = shallowRef(new Set<string>());
  const structureNodeIds = shallowRef(new Set<string>());
  const relationIds = shallowRef(new Set<string>());
  const marquee = useCanvasMarqueeSelection({
    clear,
    onEmptyCommit: options.onEmptyStageCommit,
    layouts: options.layouts,
    nodeIds,
    sectionBounds: options.sectionBounds,
    notify,
    structureNodeIds,
    structureSelectionForNode: options.structureSelectionForNode,
  });
  function selectNode(nodeId: string, event: PointerEvent) {
    if (event.button !== 0) return;
    const structureNodeId = options.structureSelectionForNode(nodeId);
    if (structureNodeId) {
      selectStructureNode(structureNodeId, event);
      return;
    }
    const additive = isAdditiveSelection(event);
    if (!additive && nodeIds.value.has(nodeId)) return;
    const next = new Set(additive ? nodeIds.value : []);
    if (next.has(nodeId) && additive) next.delete(nodeId);
    else next.add(nodeId);
    nodeIds.value = next;
    if (!additive) structureNodeIds.value = new Set();
    relationIds.value = new Set();
    notify();
  }
  /** Selects the relations one line stands for, as a unit. */
  function selectRelation(lineRelationIds: readonly string[], event: PointerEvent) {
    if (event.button !== 0) return;
    const additive = isAdditiveSelection(event);
    const next = new Set(additive ? relationIds.value : []);
    const deselect = additive && lineRelationIds.every((id) => next.has(id));
    for (const id of lineRelationIds) {
      if (deselect) next.delete(id);
      else next.add(id);
    }
    nodeIds.value = new Set();
    structureNodeIds.value = new Set();
    relationIds.value = next;
    notify();
  }
  function selectNodeForContextMenu(nodeId: string) {
    const structureNodeId = options.structureSelectionForNode(nodeId);
    if (structureNodeId) {
      selectStructureNodeForContextMenu(structureNodeId);
      return;
    }
    if (nodeIds.value.has(nodeId)) return;
    setNodeIds([nodeId]);
  }
  function selectRelationForContextMenu(lineRelationIds: readonly string[]) {
    if (lineRelationIds.every((id) => relationIds.value.has(id))) return;
    nodeIds.value = new Set();
    structureNodeIds.value = new Set();
    relationIds.value = new Set(lineRelationIds);
    notify();
  }
  function setNodeIds(selectedNodeIds: readonly string[]) {
    nodeIds.value = new Set(selectedNodeIds);
    structureNodeIds.value = new Set();
    relationIds.value = new Set();
    notify();
  }
  function setStructureNodeIds(selectedStructureNodeIds: readonly string[]) {
    structureNodeIds.value = new Set(selectedStructureNodeIds);
    nodeIds.value = new Set();
    relationIds.value = new Set();
    notify();
  }
  function setSelection(next: { nodeIds?: readonly string[]; structureNodeIds?: readonly string[] }) {
    nodeIds.value = new Set(next.nodeIds ?? []);
    structureNodeIds.value = new Set(next.structureNodeIds ?? []);
    relationIds.value = new Set();
    notify();
  }
  function clear() {
    nodeIds.value = new Set();
    structureNodeIds.value = new Set();
    relationIds.value = new Set();
    notify();
  }
  function notify() {
    const normalized = normalizeCanvasSelection(
      nodeIds.value,
      structureNodeIds.value,
      toValue(options.structureIndex),
    );
    nodeIds.value = normalized.nodeIds;
    structureNodeIds.value = normalized.structureNodeIds;
    const snapshot = createCanvasSelectionSnapshot({
      layouts: toValue(options.layouts),
      nodeIds: nodeIds.value,
      relationIds: relationIds.value,
      relationBoundsById: toValue(options.relationBoundsById),
      structureNodeIds: structureNodeIds.value,
      structureBoundsById: toValue(options.structureBoundsById),
    });
    options.changed(snapshot);
  }
  function selectStructureNode(structureNodeId: string, event: PointerEvent) {
    if (event.button !== 0) return;
    const additive = isAdditiveSelection(event);
    if (!additive && structureNodeIds.value.has(structureNodeId)) return;
    const next = new Set(additive ? structureNodeIds.value : []);
    if (next.has(structureNodeId) && additive) next.delete(structureNodeId);
    else next.add(structureNodeId);
    structureNodeIds.value = next;
    if (!additive) nodeIds.value = new Set();
    relationIds.value = new Set();
    notify();
  }
  function selectStructureNodeForContextMenu(structureNodeId: string) {
    if (structureNodeIds.value.has(structureNodeId)) return;
    setStructureNodeIds([structureNodeId]);
  }
  watch(
    () => toValue(options.layouts),
    (currentLayouts) => {
      if (!nodeIds.value.size) return;
      const visibleIds = new Set(currentLayouts.map(({ nodeId }) => nodeId));
      const retained = new Set([...nodeIds.value].filter((id) => visibleIds.has(id)));
      if (retained.size !== nodeIds.value.size) nodeIds.value = retained;
      notify();
    },
  );
  watch(
    () => toValue(options.relationBoundsById),
    (currentBounds) => {
      if (!relationIds.value.size) return;
      const retained = new Set([...relationIds.value].filter((id) => currentBounds.has(id)));
      if (retained.size === relationIds.value.size) return;
      relationIds.value = retained;
      notify();
    },
  );
  watch(
    () => toValue(options.availableStructureNodeIds),
    (availableIds) => {
      if (!structureNodeIds.value.size) return;
      const retained = new Set([...structureNodeIds.value].filter((id) => availableIds.has(id)));
      if (retained.size === structureNodeIds.value.size) return;
      structureNodeIds.value = retained;
      notify();
    },
  );
  watch(
    () => toValue(options.structureBoundsById),
    () => {
      if (structureNodeIds.value.size) notify();
    },
  );
  return {
    beginMarquee: marquee.begin,
    cancelMarquee: marquee.cancel,
    clear,
    endMarquee: marquee.end,
    marqueeRect: marquee.marqueeRect,
    moveMarquee: marquee.move,
    nodeIds,
    relationIds,
    selectNode,
    selectNodeForContextMenu,
    selectRelation,
    selectRelationForContextMenu,
    selectStructureNode,
    selectStructureNodeForContextMenu,
    setNodeIds,
    setSelection,
    setStructureNodeIds,
    structureNodeIds,
    structureSelectionForNode: options.structureSelectionForNode,
  };
}
function isAdditiveSelection(event: PointerEvent) {
  return event.metaKey || event.ctrlKey || event.shiftKey;
}
