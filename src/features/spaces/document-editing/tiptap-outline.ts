import {
  headingActivationLine,
  isScrolledNearBottom,
  resolveActiveHeadingId,
} from "../model/reading/heading-activation";

interface OutlineNode {
  type: { name: string };
  attrs: Record<string, unknown>;
  textContent: string;
}

interface OutlineEditor {
  state: { doc: { descendants: (visitor: (node: OutlineNode, position: number) => void) => void } };
  view: { nodeDOM: (position: number) => Node | null };
}

export interface SpaceTiptapHeading {
  id: string;
  level: 1 | 2 | 3 | 4 | 5 | 6;
  text: string;
  position: number;
}

export function spaceTiptapHeadings(editor?: OutlineEditor): SpaceTiptapHeading[] {
  if (!editor) return [];
  const headings: SpaceTiptapHeading[] = [];
  editor.state.doc.descendants((node, position) => {
    if (node.type.name !== "heading") return;
    const level = Number(node.attrs.level);
    if (level < 1 || level > 6) return;
    headings.push({
      id: `heading-${position}`,
      level: level as 1 | 2 | 3 | 4 | 5 | 6,
      text: node.textContent || "Untitled",
      position,
    });
  });
  return headings;
}

export function activeHeadingFromScroll(
  editor: OutlineEditor | undefined,
  headings: readonly SpaceTiptapHeading[],
  scrollRoot: HTMLElement | undefined,
): string | undefined {
  if (!editor || !scrollRoot || headings.length === 0) return undefined;
  const activationLine = headingActivationLine(
    scrollRoot.getBoundingClientRect().top,
    scrollRoot.clientHeight,
  );
  const active = lastHeadingAbove(editor, headings, activationLine);
  return resolveActiveHeadingId({
    nearBottom: isScrolledNearBottom(scrollRoot),
    orderedIds: headings.map((heading) => heading.id),
    activeId: active?.id,
  });
}

function lastHeadingAbove(
  editor: OutlineEditor,
  headings: readonly SpaceTiptapHeading[],
  activationLine: number,
) {
  let active: SpaceTiptapHeading | undefined;
  for (const heading of headings) {
    const node = editor.view.nodeDOM(heading.position);
    if (!(node instanceof HTMLElement)) continue;
    if (node.getBoundingClientRect().top > activationLine) break;
    active = heading;
  }
  return active;
}
