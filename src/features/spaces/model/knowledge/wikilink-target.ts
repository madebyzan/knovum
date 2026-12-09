import type { SpaceCanvasNode } from "../nodes/canvas-node";
import type { SpaceNodePayload } from "../nodes/node-payload";
import { isSpaceSemanticNode } from "./semantic-node";

const MARKDOWN_WIKILINK_TOKEN_RE = /\[\[[^[\]\r\n]+\]\]/g;

/**
 * Builds a case-insensitive title -> node lookup map for all uniquely titled live semantic nodes
 * in a Space. Titles shared by 2+ nodes are omitted so auto-resolution never guesses ambiguously.
 */
export function buildUniqueWikiLinkTitleIndex(
  nodes: readonly SpaceCanvasNode[],
): ReadonlyMap<string, SpaceCanvasNode> {
  const index = new Map<string, SpaceCanvasNode | null>();
  for (const node of nodes) {
    if (!isSpaceSemanticNode(node)) continue;
    const normalized = node.data.title.trim().toLowerCase();
    if (!normalized) continue;
    index.set(normalized, index.has(normalized) ? null : node);
  }
  const unique = new Map<string, SpaceCanvasNode>();
  for (const [key, value] of index) {
    if (value) unique.set(key, value);
  }
  return unique;
}

function collectTiptapWikiLinks(
  node: { type?: string; attrs?: Record<string, unknown>; content?: readonly unknown[] } | undefined,
  out: string[],
) {
  if (!node) return;
  if (node.type === "wikiLink") {
    const attrs = node.attrs ?? {};
    out.push(
      `${String(attrs.targetNodeId ?? "")}|${String(attrs.targetTitle ?? "")}|${String(attrs.alias ?? "")}`,
    );
    return;
  }
  if (!Array.isArray(node.content)) return;
  for (const child of node.content) {
    collectTiptapWikiLinks(
      child as { type?: string; attrs?: Record<string, unknown>; content?: readonly unknown[] },
      out,
    );
  }
}

function wikiLinkSignature(payload: SpaceNodePayload | undefined): string {
  if (!payload) return "";
  if (payload.kind === "markdown") {
    return (payload.text.match(MARKDOWN_WIKILINK_TOKEN_RE) ?? []).join("\0");
  }
  if (payload.kind === "note") {
    const out: string[] = [];
    collectTiptapWikiLinks(payload.tiptapContent, out);
    return out.join("\0");
  }
  return "";
}

/**
 * Returns true when a payload edit can change outgoing or incoming WikiLink resolution in the Space
 * (either the node's title changed or its inline WikiLink tokens/nodes changed).
 */
export function didNodeWikiLinksChange(
  previous: SpaceNodePayload | undefined,
  next: SpaceNodePayload,
): boolean {
  if (previous?.title !== next.title) return true;
  return wikiLinkSignature(previous) !== wikiLinkSignature(next);
}
