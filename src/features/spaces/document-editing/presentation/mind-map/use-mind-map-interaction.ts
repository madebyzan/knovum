import { computed, nextTick, ref, shallowRef } from "vue";

import { usePointerDrag, type ViewportPoint } from "../../../../../shared/ui/use-pointer-drag";
import type { MindMapDropPosition, MindMapLayoutNode } from "../../../model/mind-map/mind-map-document";
import { resolveMindMapArrowNeighbor, type MindMapArrowKey } from "../../../model/mind-map/mind-map-geometry";

interface MindMapDropTarget {
  readonly id: string;
  readonly position: MindMapDropPosition;
}

interface MindMapInteractionOptions {
  readonly isEditable: () => boolean;
  readonly getNodes: () => readonly MindMapLayoutNode[];
  readonly onSelect: (id: string) => void;
  readonly onActivate: (id: string) => void;
  readonly onInsertChild: (parentId: string) => string | undefined;
  readonly onInsertSibling: (branchId: string) => string | undefined;
  readonly onRename: (payload: { readonly id: string; readonly title: string }) => void;
  readonly onRemove: (id: string) => void;
  readonly onMove: (payload: {
    readonly sourceId: string;
    readonly targetId: string;
    readonly position: MindMapDropPosition;
  }) => void;
}

const ARROW_KEYS = new Set<string>(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);

function resolveDropTargetAt(point: ViewportPoint, sourceId: string): MindMapDropTarget | undefined {
  const elements = document.elementsFromPoint(point.x, point.y);
  for (const element of elements) {
    const nodeEl = element.closest<HTMLElement>("[data-mind-map-node-id]");
    const targetId = nodeEl?.dataset.mindMapNodeId;
    if (!nodeEl || !targetId || targetId === sourceId) continue;
    const isRoot = nodeEl.dataset.mindMapNodeRoot === "true";
    const rect = nodeEl.getBoundingClientRect();
    const ratio = (point.y - rect.top) / Math.max(1, rect.height);
    const position: MindMapDropPosition = isRoot
      ? "inside"
      : ratio < 0.28
        ? "before"
        : ratio > 0.72
          ? "after"
          : "inside";
    return { id: targetId, position };
  }
  return undefined;
}

function focusNodeElement(id: string) {
  void nextTick(() => {
    document.querySelector<HTMLElement>(`[data-mind-map-node-id="${id}"]`)?.focus();
  });
}

export function useMindMapInteraction(options: MindMapInteractionOptions) {
  const collapsedIds = ref<Set<string>>(new Set());
  const editingId = shallowRef<string | undefined>(undefined);
  const editingDraft = shallowRef("");
  let activeDragSourceId = "";

  const pointerDrag = usePointerDrag<string, MindMapDropTarget>({
    targetAt: (point) => resolveDropTargetAt(point, activeDragSourceId),
    drop: (sourceId, target) => {
      if (sourceId !== target.id) {
        options.onMove({ sourceId, targetId: target.id, position: target.position });
      }
    },
  });

  const dropTarget = computed(() => pointerDrag.drag.value?.target);

  function setCollapsedIds(next: Set<string>) {
    collapsedIds.value = next;
  }

  function toggleCollapse(id: string) {
    const next = new Set(collapsedIds.value);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    collapsedIds.value = next;
  }

  function ensureExpanded(id: string) {
    if (!collapsedIds.value.has(id)) return;
    const next = new Set(collapsedIds.value);
    next.delete(id);
    collapsedIds.value = next;
  }

  function beginRenameById(id: string, initialTitle: string) {
    if (!options.isEditable()) return;
    editingId.value = id;
    editingDraft.value = initialTitle;
    void nextTick(() => {
      const input = document.querySelector<HTMLInputElement>(`[data-mind-map-edit-input="${id}"]`);
      input?.focus();
      input?.select();
    });
  }

  function beginRename(node: MindMapLayoutNode) {
    beginRenameById(node.id, node.title);
  }

  function commitRename() {
    const id = editingId.value;
    if (!id) return;
    const trimmed = editingDraft.value.trim();
    editingId.value = undefined;
    if (trimmed) options.onRename({ id, title: trimmed });
    focusNodeElement(id);
  }

  function cancelRename() {
    const id = editingId.value;
    editingId.value = undefined;
    if (id) focusNodeElement(id);
  }

  function insertAndEdit(branchId: string | undefined, defaultTitle: string) {
    if (!branchId) return;
    beginRenameById(branchId, defaultTitle);
  }

  function handleEditableKey(event: KeyboardEvent, node: MindMapLayoutNode, defaultTitle: string): boolean {
    if (event.key === "Tab") {
      event.preventDefault();
      ensureExpanded(node.id);
      insertAndEdit(options.onInsertChild(node.id), defaultTitle);
      return true;
    }
    if (event.key === "F2") {
      event.preventDefault();
      beginRename(node);
      return true;
    }
    if ((event.key === "Backspace" || event.key === "Delete") && node.depth > 0) {
      event.preventDefault();
      const fallback = node.parentId ?? "__root__";
      options.onRemove(node.id);
      focusNodeElement(fallback);
      return true;
    }
    return false;
  }

  function handleNodeKeydown(event: KeyboardEvent, node: MindMapLayoutNode, defaultTitle: string) {
    if (editingId.value === node.id) return;
    if (ARROW_KEYS.has(event.key)) {
      event.preventDefault();
      const neighbor = resolveMindMapArrowNeighbor(options.getNodes(), node.id, event.key as MindMapArrowKey);
      if (neighbor) {
        options.onSelect(neighbor);
        focusNodeElement(neighbor);
      }
      return;
    }
    if (event.key === " " && node.hasChildren) {
      event.preventDefault();
      toggleCollapse(node.id);
      return;
    }
    if (options.isEditable() && handleEditableKey(event, node, defaultTitle)) return;
    if (event.key === "Enter") {
      event.preventDefault();
      if (options.isEditable()) insertAndEdit(options.onInsertSibling(node.id), defaultTitle);
      else options.onActivate(node.id);
    }
  }

  function startBranchDrag(event: MouseEvent, node: MindMapLayoutNode) {
    if (!options.isEditable() || node.depth === 0 || editingId.value === node.id) return;
    if ((event.target as HTMLElement | null)?.closest("button,input")) return;
    activeDragSourceId = node.id;
    pointerDrag.start(event, node.id);
  }

  return {
    collapsedIds,
    editingId,
    editingDraft,
    dropTarget,
    setCollapsedIds,
    toggleCollapse,
    ensureExpanded,
    beginRename,
    beginRenameById,
    commitRename,
    cancelRename,
    handleNodeKeydown,
    startBranchDrag,
  };
}
