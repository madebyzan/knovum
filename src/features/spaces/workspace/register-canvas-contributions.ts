import {
  registerCanvasNodeClipDisabledPredicate,
  registerCanvasNodeInteractivePredicate,
} from "../canvas/workbench/canvas-node-renderer-registry";
import { useImageRemovalSessionStore } from "../derivation/image-removal-session-store";
import { useImageSelectionSessionStore } from "../derivation/image-selection-session-store";
import { useImageCommentSessionStore } from "../image-editing/comments/image-comment-session-store";
import { useImageEditSessionStore } from "../image-editing/image-edit-session-store";

let registered = false;

export function registerCanvasContributions() {
  if (registered) return;
  registered = true;
  registerCanvasNodeInteractivePredicate("image", (node) => {
    const activeEdit = useImageEditSessionStore().active;
    return (
      useImageCommentSessionStore().activeNodeId === node.id ||
      (activeEdit?.nodeId === node.id && activeEdit.tool === "crop") ||
      useImageRemovalSessionStore().active?.nodeId === node.id ||
      useImageSelectionSessionStore().active?.nodeId === node.id
    );
  });
  registerCanvasNodeClipDisabledPredicate("image", (node) => {
    const activeEdit = useImageEditSessionStore().active;
    return activeEdit?.nodeId === node.id && activeEdit.tool === "crop";
  });
}
