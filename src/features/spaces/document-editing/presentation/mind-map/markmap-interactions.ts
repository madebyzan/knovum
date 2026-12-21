import { combineGestures, panZoomGestures, type Gestures, type Markmap } from "@markmap/view";
import type { Ref, ShallowRef } from "vue";

import type { ParsedMarkmapDocument } from "../../../model/mind-map/markmap-document";
import { navigateMarkmapNode, type MarkmapArrowKey } from "../../../model/mind-map/markmap-navigation";

const ARROW_KEYS = new Set<MarkmapArrowKey>(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);

interface MarkmapGesturePorts {
  readonly parsed: Readonly<Ref<ParsedMarkmapDocument | undefined>>;
  readonly selectedNodeId: ShallowRef<string | undefined>;
  readonly onOpenInDocument: (nodeId: string) => void;
  readonly onNodeInteracted: () => void;
}

export function createMarkmapGestures(ports: MarkmapGesturePorts): Gestures {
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
        if (!mouse.ctrlKey && !mouse.metaKey) instance.toggle(target.nodeId);
        else if (instance.foldedIds.has(target.nodeId)) instance.expandAll(target.nodeId);
        else instance.foldAll(target.nodeId);
        return;
      }
      if (target.kind === "link") {
        element.ownerDocument.defaultView?.open(target.href, "_blank", "noopener,noreferrer");
        return;
      }
      ports.selectedNodeId.value = target.nodeId;
    };

    const handleDoubleClick = (event: Event) => {
      const target = targetOf(event as MouseEvent);
      if (target?.kind !== "node") return;
      event.preventDefault();
      const entry = ports.parsed.value?.indexById.get(target.nodeId);
      if (entry?.headingIndex !== undefined || entry?.isRoot) ports.onOpenInDocument(target.nodeId);
      else instance.toggle(target.nodeId);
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

interface MarkmapKeydownPorts {
  readonly getMarkmap: () => Markmap | undefined;
  readonly parsed: Readonly<Ref<ParsedMarkmapDocument | undefined>>;
  readonly selectedNodeId: ShallowRef<string | undefined>;
  readonly onOpenInDocument: (nodeId: string) => void;
}

function handleZoomShortcut(event: KeyboardEvent, markmap: Markmap | undefined): boolean {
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

function handleSelectedNodeAction(event: KeyboardEvent, ports: MarkmapKeydownPorts): void {
  const id = ports.selectedNodeId.value;
  if (!id) return;
  if (event.key === " ") {
    const hasChildren = (ports.parsed.value?.indexById.get(id)?.childCount ?? 0) > 0;
    if (!hasChildren) return;
    event.preventDefault();
    ports.getMarkmap()?.toggle(id);
    return;
  }
  if (event.key === "Enter") {
    event.preventDefault();
    ports.onOpenInDocument(id);
  }
}

export function createMarkmapKeydownHandler(ports: MarkmapKeydownPorts) {
  return (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      ports.selectedNodeId.value = undefined;
      return;
    }
    const markmap = ports.getMarkmap();
    if (handleZoomShortcut(event, markmap)) return;
    if (ARROW_KEYS.has(event.key as MarkmapArrowKey)) {
      const doc = ports.parsed.value;
      if (!markmap || !doc) return;
      event.preventDefault();
      const step = navigateMarkmapNode({
        root: doc.root,
        currentId: ports.selectedNodeId.value,
        key: event.key as MarkmapArrowKey,
        foldedIds: markmap.foldedIds,
        directionOf: (id) => markmap.result?.layout.byId.get(id)?.direction,
      });
      if (!step) return;
      if (step.unfoldNodeId) markmap.setFolded(step.unfoldNodeId, false);
      ports.selectedNodeId.value = step.nextNodeId;
      return;
    }
    handleSelectedNodeAction(event, ports);
  };
}
