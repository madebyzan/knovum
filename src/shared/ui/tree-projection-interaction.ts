import { computed, nextTick, ref, shallowRef } from "vue";

import type { TreeDropPosition, TreeLayoutNode, TreeProjectionTone } from "./tree-projection-geometry";
import { usePointerDrag, type ViewportPoint } from "./use-pointer-drag";

export function treeEdgeStroke(tone: TreeProjectionTone): string {
  if (tone === "success") return "var(--color-fg-success)";
  if (tone === "danger") return "var(--color-fg-danger)";
  if (tone === "warning") return "var(--color-fg-warning)";
  if (tone === "accent") return "var(--color-fg-accent)";
  return "var(--color-stroke-strong)";
}

export function treeBadgeClass(tone: TreeProjectionTone): string {
  if (tone === "success") return "bg-surface-success-subtle text-fg-success";
  if (tone === "danger") return "bg-surface-danger-subtle text-fg-danger";
  if (tone === "warning") return "bg-surface-warning-subtle text-fg-warning";
  if (tone === "accent") return "bg-surface-accent-subtle text-fg-accent";
  return "bg-surface-control text-fg-secondary";
}

interface TreeDropTarget {
  readonly id: string;
  readonly position: TreeDropPosition;
}

interface TreeInteractionCallbacks {
  readonly isEditable: () => boolean;
  readonly isDraggable: () => boolean;
  readonly onActivate: (id: string) => void;
  readonly onInsertChild: (parentId: string) => void;
  readonly onInsertSibling: (nodeId: string) => void;
  readonly onRename: (payload: { id: string; title: string }) => void;
  readonly onRemove: (id: string) => void;
  readonly onMove: (payload: { sourceId: string; targetId: string; position: TreeDropPosition }) => void;
}

function resolveDropTargetAt(point: ViewportPoint, sourceId: string): TreeDropTarget | undefined {
  const elements = document.elementsFromPoint(point.x, point.y);
  for (const element of elements) {
    const nodeEl = element.closest<HTMLElement>("[data-tree-node-id]");
    const targetId = nodeEl?.dataset.treeNodeId;
    if (!nodeEl || !targetId || targetId === sourceId) continue;
    const isRoot = nodeEl.dataset.treeNodeRoot === "true";
    const rect = nodeEl.getBoundingClientRect();
    const ratio = (point.y - rect.top) / Math.max(1, rect.height);
    const position: TreeDropPosition = isRoot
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

export function useTreeProjectionInteraction(callbacks: TreeInteractionCallbacks) {
  const collapsedIds = ref<Set<string>>(new Set());
  const zoomScale = shallowRef(1);
  const editingId = shallowRef<string | undefined>(undefined);
  const editingDraft = shallowRef("");
  let activeSourceId = "";

  const pointerDrag = usePointerDrag<string, TreeDropTarget>({
    targetAt: (point) => resolveDropTargetAt(point, activeSourceId),
    drop: (sourceId, target) => {
      if (sourceId !== target.id) {
        callbacks.onMove({ sourceId, targetId: target.id, position: target.position });
      }
    },
  });

  const dropTarget = computed(() => pointerDrag.drag.value?.target);

  function toggleCollapse(id: string) {
    const next = new Set(collapsedIds.value);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    collapsedIds.value = next;
  }

  function stepZoom(delta: number) {
    zoomScale.value = Math.min(1.5, Math.max(0.55, Math.round((zoomScale.value + delta) * 100) / 100));
  }

  function beginRename(node: TreeLayoutNode) {
    if (!callbacks.isEditable()) return;
    editingId.value = node.id;
    editingDraft.value = node.item.title;
    void nextTick(() => {
      const input = document.querySelector<HTMLInputElement>(`[data-tree-edit-input="${node.id}"]`);
      input?.focus();
      input?.select();
    });
  }

  function commitRename() {
    const id = editingId.value;
    if (!id) return;
    const trimmed = editingDraft.value.trim();
    editingId.value = undefined;
    if (trimmed) callbacks.onRename({ id, title: trimmed });
  }

  function handleEditableKey(event: KeyboardEvent, node: TreeLayoutNode): boolean {
    if (event.key === "Tab") {
      event.preventDefault();
      callbacks.onInsertChild(node.id);
      return true;
    }
    if (event.key === "F2") {
      event.preventDefault();
      beginRename(node);
      return true;
    }
    if ((event.key === "Backspace" || event.key === "Delete") && node.depth > 0) {
      event.preventDefault();
      callbacks.onRemove(node.id);
      return true;
    }
    return false;
  }

  function handleNodeKeydown(event: KeyboardEvent, node: TreeLayoutNode) {
    if (editingId.value === node.id) return;
    if (callbacks.isEditable() && handleEditableKey(event, node)) return;
    if (event.key === "Enter") {
      event.preventDefault();
      if (callbacks.isEditable()) callbacks.onInsertSibling(node.id);
      else callbacks.onActivate(node.id);
      return;
    }
    if (event.key === " " && node.hasChildren) {
      event.preventDefault();
      toggleCollapse(node.id);
    }
  }

  function startBranchDrag(event: MouseEvent, node: TreeLayoutNode) {
    if (!callbacks.isDraggable() || node.depth === 0 || editingId.value === node.id) return;
    if ((event.target as HTMLElement | null)?.closest("button,input")) return;
    activeSourceId = node.id;
    pointerDrag.start(event, node.id);
  }

  return {
    collapsedIds,
    zoomScale,
    editingId,
    editingDraft,
    dropTarget,
    toggleCollapse,
    stepZoom,
    beginRename,
    commitRename,
    handleNodeKeydown,
    startBranchDrag,
  };
}
