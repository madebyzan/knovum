import { unionRects } from "@markmap/core";
import { combineGestures, panZoomGestures, type Gestures, type Markmap } from "@markmap/view";
import type { Ref, ShallowRef } from "vue";

import { parseKnovumNodeHref } from "../../../../shared/contracts/link-destination";
import type { ParsedMindMapDocument } from "../../model/mind-map/document";
import { navigateMindMapNode, type MindMapArrowKey } from "../../model/mind-map/navigation";

const ARROW_KEYS = new Set<MindMapArrowKey>(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
const INTERACTIVE_TARGET_SELECTOR =
  "[data-mind-map-overlay], button, a, input, textarea, select, [contenteditable='true']";
const REVEAL_EDGE_MARGIN_PX = 48;

interface MindMapGesturePorts {
  readonly parsed: Readonly<Ref<ParsedMindMapDocument | undefined>>;
  readonly selectedNodeId: ShallowRef<string | undefined>;
  readonly onOpenInDocument: (nodeId: string) => void;
  readonly onOpenSpaceNode?: ((nodeId: string) => void) | undefined;
  readonly onNodeInteracted: () => void;
}

/**
 * Checks whether a node and its immediate visible children extend beyond the viewport margins;
 * if so, smoothly centers the branch at the current zoom scale instead of leaving children clipped off-screen.
 */
function revealExpandedBranchIfClipped(instance: Markmap, nodeId: string): void {
  const target = instance.result?.layout.byId.get(nodeId);
  const host = instance.element.getBoundingClientRect();
  if (!target || !host.width || !host.height) return;

  const bounds = unionRects([target.rect, ...target.children.map((child) => child.rect)]);
  const transform = instance.transform;
  const overflows =
    transform.applyX(bounds.x) < REVEAL_EDGE_MARGIN_PX ||
    transform.applyX(bounds.x + bounds.width) > host.width - REVEAL_EDGE_MARGIN_PX ||
    transform.applyY(bounds.y) < REVEAL_EDGE_MARGIN_PX ||
    transform.applyY(bounds.y + bounds.height) > host.height - REVEAL_EDGE_MARGIN_PX;

  if (overflows) instance.focusNode(nodeId);
}

function handleToggleClick(instance: Markmap, nodeId: string, recursive: boolean): void {
  const wasFolded = instance.foldedIds.has(nodeId);
  if (!recursive) instance.toggle(nodeId);
  else if (wasFolded) instance.expandAll(nodeId);
  else instance.foldAll(nodeId);
  if (wasFolded) revealExpandedBranchIfClipped(instance, nodeId);
}

export function createMindMapGestures(ports: MindMapGesturePorts): Gestures {
  return combineGestures(panZoomGestures, (instance) => {
    const element = instance.element as HTMLElement;
    const targetOf = ({ clientX, clientY }: MouseEvent) =>
      instance.hitAt(...instance.layoutPoint(clientX, clientY));

    const handleClick = (event: Event) => {
      if (event.defaultPrevented) return;
      const mouse = event as MouseEvent;
      const target = targetOf(mouse);
      ports.onNodeInteracted();
      if (!target) {
        ports.selectedNodeId.value = undefined;
        return;
      }
      if (target.kind === "toggle") {
        handleToggleClick(instance, target.nodeId, mouse.ctrlKey || mouse.metaKey);
        return;
      }
      if (target.kind === "link") {
        const spaceNodeId = parseKnovumNodeHref(target.href);
        if (spaceNodeId) {
          ports.onOpenSpaceNode?.(spaceNodeId);
        } else {
          element.ownerDocument.defaultView?.open(target.href, "_blank", "noopener,noreferrer");
        }
        return;
      }
      ports.selectedNodeId.value = target.nodeId;
    };

    const handleDoubleClick = (event: Event) => {
      const target = targetOf(event as MouseEvent);
      if (!target) {
        event.preventDefault();
        instance.fit();
        return;
      }
      if (target.kind !== "node") return;
      event.preventDefault();
      const projection = ports.parsed.value?.indexById.get(target.nodeId);
      if (projection?.nearestHeadingIndex !== undefined || projection?.isRoot) {
        ports.onOpenInDocument(target.nodeId);
      } else {
        handleToggleClick(instance, target.nodeId, false);
      }
    };

    const handleHover = (event: Event) => {
      const pointer = event as PointerEvent;
      if (pointer.buttons) return;
      element.style.cursor = targetOf(pointer) ? "pointer" : "";
    };

    element.addEventListener("click", handleClick);
    element.addEventListener("dblclick", handleDoubleClick);
    element.addEventListener("pointermove", handleHover);
    return () => {
      element.removeEventListener("click", handleClick);
      element.removeEventListener("dblclick", handleDoubleClick);
      element.removeEventListener("pointermove", handleHover);
      element.style.cursor = "";
    };
  });
}

interface MindMapKeydownPorts {
  readonly getMarkmap: () => Markmap | undefined;
  readonly parsed: Readonly<Ref<ParsedMindMapDocument | undefined>>;
  readonly selectedNodeId: ShallowRef<string | undefined>;
  readonly onOpenInDocument: (nodeId: string) => void;
}

function isFromInteractiveOverlay(event: KeyboardEvent): boolean {
  const target = event.target;
  return target instanceof Element && Boolean(target.closest(INTERACTIVE_TARGET_SELECTOR));
}

function handleModZoomShortcut(event: KeyboardEvent, markmap: Markmap | undefined): boolean {
  if (!(event.metaKey || event.ctrlKey)) return false;
  if (event.key === "0") {
    event.preventDefault();
    markmap?.fit();
    return true;
  }
  if (event.key === "=" || event.key === "+") {
    event.preventDefault();
    markmap?.zoomIn();
    return true;
  }
  if (event.key === "-") {
    event.preventDefault();
    markmap?.zoomOut();
    return true;
  }
  return false;
}

function handleShiftCameraShortcut(
  event: KeyboardEvent,
  markmap: Markmap | undefined,
  selectedId: string | undefined,
): boolean {
  if (event.metaKey || event.ctrlKey || !event.shiftKey) return false;
  if (event.code === "Digit2") {
    event.preventDefault();
    markmap?.fit();
    return true;
  }
  if (event.code === "Digit1" && selectedId) {
    event.preventDefault();
    markmap?.focusNode(selectedId);
    return true;
  }
  return false;
}

function handleCameraShortcut(
  event: KeyboardEvent,
  markmap: Markmap | undefined,
  selectedId: string | undefined,
): boolean {
  return handleModZoomShortcut(event, markmap) || handleShiftCameraShortcut(event, markmap, selectedId);
}

function handleSelectedNodeAction(event: KeyboardEvent, ports: MindMapKeydownPorts): void {
  const id = ports.selectedNodeId.value;
  const markmap = ports.getMarkmap();
  if (!id || !markmap) return;
  if (event.key === " ") {
    const hasChildren = (ports.parsed.value?.indexById.get(id)?.childCount ?? 0) > 0;
    if (!hasChildren) return;
    event.preventDefault();
    handleToggleClick(markmap, id, false);
    return;
  }
  if (event.key === "Enter") {
    event.preventDefault();
    ports.onOpenInDocument(id);
  }
}

export function createMindMapKeydownHandler(ports: MindMapKeydownPorts) {
  return (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      ports.selectedNodeId.value = undefined;
      return;
    }
    if (isFromInteractiveOverlay(event)) return;
    const markmap = ports.getMarkmap();
    if (handleCameraShortcut(event, markmap, ports.selectedNodeId.value)) return;
    if (ARROW_KEYS.has(event.key as MindMapArrowKey)) {
      const doc = ports.parsed.value;
      if (!markmap || !doc) return;
      event.preventDefault();
      const step = navigateMindMapNode({
        root: doc.root,
        indexById: doc.indexById,
        currentId: ports.selectedNodeId.value,
        key: event.key as MindMapArrowKey,
        foldedIds: markmap.foldedIds,
        directionOf: (id) => markmap.result?.layout.byId.get(id)?.direction,
      });
      if (!step) return;
      if (step.unfoldNodeId) markmap.setFolded(step.unfoldNodeId, false);
      ports.selectedNodeId.value = step.nextNodeId;
      revealExpandedBranchIfClipped(markmap, step.unfoldNodeId ?? step.nextNodeId);
      return;
    }
    handleSelectedNodeAction(event, ports);
  };
}
