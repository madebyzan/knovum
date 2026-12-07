import { isSpaceEditorNode } from "../canvas/core/node-capabilities";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import type { SpaceEditorTab } from "./workbench-tab";

interface EditorSessionSnapshot {
  readonly error: "missing" | "conflict" | undefined;
  readonly dirty: boolean;
  readonly saving: boolean;
}

export interface EditorSessionAdapter {
  open(tab: SpaceEditorTab, node: SpaceCanvasNode): void;
  synchronize(tabId: string, node: SpaceCanvasNode | undefined): void;
  snapshot(tabId: string): EditorSessionSnapshot | undefined;
  release(tabId: string): void;
}

type EditorSessionAdapterFactory = () => EditorSessionAdapter;

const adapterFactories = new Map<SpaceEditorTab["kind"], EditorSessionAdapterFactory>();

export function registerEditorSessionAdapter(
  kind: SpaceEditorTab["kind"],
  factory: EditorSessionAdapterFactory,
) {
  adapterFactories.set(kind, factory);
}

export function resolveEditorSessionAdapter(kind: SpaceEditorTab["kind"]): EditorSessionAdapter {
  const factory = adapterFactories.get(kind);
  if (!factory) throw new Error(`Editor session adapter is not registered for ${kind}`);
  return factory();
}

/** Whether the `kind` editor edits `node`; an editor tab exists only for content its editor accepts. */
export function acceptsEditorContent(kind: SpaceEditorTab["kind"], node: SpaceCanvasNode) {
  return kind === "document" ? isSpaceEditorNode(node) : node.data.kind === "video";
}

export function createEditorSessions() {
  return {
    open(tab: SpaceEditorTab, node: SpaceCanvasNode) {
      if (!acceptsEditorContent(tab.kind, node))
        throw new Error(`Content does not support the ${tab.kind} editor`);
      resolveEditorSessionAdapter(tab.kind).open(tab, node);
    },
    canDiscard(tab: SpaceEditorTab) {
      return Boolean(resolveEditorSessionAdapter(tab.kind).snapshot(tab.id)?.error);
    },
    release(tab: SpaceEditorTab) {
      resolveEditorSessionAdapter(tab.kind).release(tab.id);
    },
  };
}
