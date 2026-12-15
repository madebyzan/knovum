import type { Editor } from "@tiptap/core";

export interface TopLevelBlockMetric {
  readonly index: number;
  readonly pos: number;
  readonly top: number;
  readonly bottom: number;
  readonly handleTop: number;
  readonly label: string;
}

export interface BlockDropSlot {
  readonly targetIndex: number;
  readonly lineTop: number;
}

const HANDLE_HEIGHT = 22;
const BOX_BLOCK_TYPES = new Set(["codeBlock", "callout", "table"]);
const LIST_BLOCK_TYPES = new Set(["bulletList", "orderedList", "taskList"]);

function computeOpticalHandleTop(dom: HTMLElement, nodeType: string, top: number, height: number): number {
  if (nodeType === "horizontalRule") return Math.round(top + (height - HANDLE_HEIGHT) / 2);
  if (nodeType === "toggleBlock") return Math.round(top + 2);
  if (BOX_BLOCK_TYPES.has(nodeType)) return Math.round(top + 8);
  const sample = LIST_BLOCK_TYPES.has(nodeType)
    ? (dom.querySelector<HTMLElement>("li > p, li > div, li") ?? dom)
    : dom;
  const style = getComputedStyle(sample);
  const fontSize = Number.parseFloat(style.fontSize) || 15;
  const parsedLineHeight = Number.parseFloat(style.lineHeight);
  const lineHeight = Number.isFinite(parsedLineHeight) ? parsedLineHeight : fontSize * 1.5;
  const paddingTop = Number.parseFloat(style.paddingTop) || 0;
  return Math.round(top + paddingTop + Math.max(0, (lineHeight - HANDLE_HEIGHT) / 2));
}

function buildBlockMetric(
  dom: HTMLElement,
  nodeType: string,
  nodeText: string,
  index: number,
  pos: number,
  hostTop: number,
): TopLevelBlockMetric {
  const rect = dom.getBoundingClientRect();
  const top = rect.top - hostTop;
  const bottom = rect.bottom - hostTop;
  const text = nodeText.trim().replace(/\s+/gu, " ");
  return {
    index,
    pos,
    top,
    bottom,
    handleTop: computeOpticalHandleTop(dom, nodeType, top, rect.height),
    label: text.slice(0, 48),
  };
}

function directProseChild(node: Element | null, proseDom: HTMLElement): HTMLElement | null {
  let current: Element | null = node;
  while (current && current.parentElement !== proseDom) {
    current = current.parentElement;
  }
  return current instanceof HTMLElement && current.parentElement === proseDom ? current : null;
}

/**
 * O(1) hover hit-test for the top-level ProseMirror block at `clientY`.
 * Avoids walking every block in long documents on every `pointermove`, which otherwise forces
 * hundreds of synchronous `getBoundingClientRect` + `getComputedStyle` layout thrashes per frame.
 */
export function measureBlockAtPoint(
  editor: Editor,
  hostEl: HTMLElement,
  clientY: number,
): TopLevelBlockMetric | null {
  if (editor.isDestroyed) return null;
  const hostRect = hostEl.getBoundingClientRect();
  const yInHost = clientY - hostRect.top;
  if (yInHost < -4 || yInHost > hostRect.height + 4) return null;

  const proseDom = editor.view.dom;
  const proseRect = proseDom.getBoundingClientRect();
  if (proseRect.width <= 0) return null;
  const probeX = proseRect.left + Math.min(Math.max(24, proseRect.width / 2), proseRect.width - 1);

  let blockEl: HTMLElement | null = null;
  for (const offsetY of [0, -8, 8]) {
    const hit = document.elementFromPoint(probeX, clientY + offsetY);
    blockEl = directProseChild(hit, proseDom);
    if (blockEl) break;
  }
  if (!blockEl) return null;

  try {
    const rawPos = editor.view.posAtDOM(blockEl, 0);
    const clampedPos = Math.min(Math.max(0, rawPos), editor.state.doc.content.size);
    const resolved = editor.state.doc.resolve(clampedPos);
    const childCount = editor.state.doc.childCount;
    let index = resolved.index(0);
    let pos = resolved.depth >= 1 ? resolved.before(1) : clampedPos;
    if (index >= childCount) {
      index = childCount - 1;
      if (index < 0) return null;
      pos = editor.state.doc.content.size - editor.state.doc.child(index).nodeSize;
    } else if (editor.view.nodeDOM(pos) !== blockEl && index > 0) {
      const prevNode = editor.state.doc.child(index - 1);
      const prevPos = pos - prevNode.nodeSize;
      if (editor.view.nodeDOM(prevPos) === blockEl) {
        index -= 1;
        pos = prevPos;
      }
    }
    const node = editor.state.doc.child(index);
    return buildBlockMetric(blockEl, node.type.name, node.textContent, index, pos, hostRect.top);
  } catch {
    return null;
  }
}

export function measureTopLevelBlocks(editor: Editor, hostEl: HTMLElement): readonly TopLevelBlockMetric[] {
  if (editor.isDestroyed) return [];
  const hostTop = hostEl.getBoundingClientRect().top;
  const metrics: TopLevelBlockMetric[] = [];
  editor.state.doc.forEach((node, offset, index) => {
    const dom = editor.view.nodeDOM(offset);
    if (!(dom instanceof HTMLElement)) return;
    metrics.push(buildBlockMetric(dom, node.type.name, node.textContent, index, offset, hostTop));
  });
  return metrics;
}

export function hitTestHoveredBlock(
  metrics: readonly TopLevelBlockMetric[],
  yInHost: number,
): TopLevelBlockMetric | null {
  let nearest: TopLevelBlockMetric | null = null;
  let nearestDistance = 16;
  for (const item of metrics) {
    if (yInHost >= item.top - 4 && yInHost <= item.bottom + 4) return item;
    const dist = Math.min(Math.abs(yInHost - item.top), Math.abs(yInHost - item.bottom));
    if (dist < nearestDistance) {
      nearestDistance = dist;
      nearest = item;
    }
  }
  return nearest;
}

export function resolveBlockDropSlot(
  metrics: readonly TopLevelBlockMetric[],
  yInHost: number,
): BlockDropSlot | null {
  if (!metrics.length) return null;
  for (let index = 0; index < metrics.length; index += 1) {
    const current = metrics[index]!;
    const midpoint = (current.top + current.bottom) / 2;
    if (yInHost <= midpoint) {
      const previous = metrics[index - 1];
      const lineTop = previous ? (previous.bottom + current.top) / 2 : current.top - 4;
      return { targetIndex: index, lineTop: Math.round(lineTop) };
    }
  }
  const last = metrics[metrics.length - 1]!;
  return { targetIndex: metrics.length, lineTop: Math.round(last.bottom + 4) };
}
