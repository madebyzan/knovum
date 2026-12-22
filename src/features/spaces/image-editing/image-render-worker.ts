import type { ImageEdit } from "../model/media/image-edit";
/* oxlint-disable unicorn/require-post-message-target-origin -- DedicatedWorkerGlobalScope.postMessage transfers ImageBitmap, not a Window message. */
import { renderEditedImage, type ImageCanvasSize } from "./canvas-image-renderer";
import { getOffscreenCanvas2dContext } from "./offscreen-canvas";

export interface ImageRenderRequest {
  image: ImageBitmap;
  size: ImageCanvasSize;
  edit: ImageEdit;
}
export type ImageRenderResponse = { bitmap: ImageBitmap } | { error: string };

globalThis.addEventListener("message", (event: MessageEvent<ImageRenderRequest>) => {
  const { image, size, edit } = event.data;
  try {
    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(size.width * size.pixelRatio)),
      Math.max(1, Math.round(size.height * size.pixelRatio)),
    );
    renderEditedImage(getOffscreenCanvas2dContext(canvas), image, size, edit);
    const bitmap = canvas.transferToImageBitmap();
    globalThis.postMessage({ bitmap } satisfies ImageRenderResponse, { transfer: [bitmap] });
  } catch (error) {
    globalThis.postMessage({ error: String(error) } satisfies ImageRenderResponse);
  } finally {
    image.close();
  }
});
