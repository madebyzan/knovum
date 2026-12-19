import {
  registerCanvasNodeClipDisabledPredicate,
  registerCanvasNodeInteractivePredicate,
} from "../canvas/host/canvas-node-renderer-registry";
import { registerDocumentSessionAdapter } from "../document-editing/document-session-store";
import { useImageCommentSessionStore } from "../image-editing/comments/image-comment-session-store";
import { useImageEditSessionStore } from "../image-editing/image-edit-session-store";
import { useImageRemovalSessionStore } from "../image-editing/image-removal-session-store";
import { useImageSelectionSessionStore } from "../image-editing/image-selection-session-store";
import { registerVideoSessionAdapter } from "../video-editing/video-session-store";

let registered = false;

export function registerCanvasContributions() {
  if (registered) return;
  registered = true;
  registerDocumentSessionAdapter();
  registerVideoSessionAdapter();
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
