import { isSpaceNodeOpenable, openSpaceNode, revealSpaceNode } from "./session/canvas/selection-actions";
import { useSpaceStore } from "./session/space-store";

/**
 * Resolves a `knovum-node://<nodeId>` target in the currently active Space: opens it when
 * openable (document, website, image, managed file, portal) or focuses it on the canvas.
 */
export async function navigateToSpaceNode(nodeId: string): Promise<boolean> {
  const store = useSpaceStore();
  const node = store.nodeById.get(nodeId);
  if (!node) return false;
  if (isSpaceNodeOpenable(node)) {
    await openSpaceNode(node);
  } else {
    revealSpaceNode(nodeId, "focus");
  }
  return true;
}
