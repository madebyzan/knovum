import { useDebounceFn, useThrottleFn } from "@vueuse/core";
import { onScopeDispose, readonly, shallowRef } from "vue";

import { logDesktopError as logError } from "../../../foundation/desktop/logger";
import { formatErrorDiagnostic, getErrorMessage } from "../../../foundation/errors/error-format";
import type { ImageEdit } from "../model/media/image-edit";
import type { ImageCanvasSize } from "./canvas-image-renderer";
import { useImageRenderWorker } from "./use-image-render-worker";

const MAX_RASTER_PIXELS = 4_000_000;

function nativeSourcePixelRatio(
  image: HTMLImageElement,
  width: number,
  height: number,
  edit: ImageEdit,
): number {
  const croppedWidth = image.naturalWidth * (edit.crop.width || 1);
  const croppedHeight = image.naturalHeight * (edit.crop.height || 1);
  if (croppedWidth <= 0 || croppedHeight <= 0) return Infinity;
  const quarterTurn = Math.abs(edit.rotation) % 180 === 90;
  const sourceWidth = quarterTurn ? croppedHeight : croppedWidth;
  const sourceHeight = quarterTurn ? croppedWidth : croppedHeight;
  return Math.max(sourceWidth / Math.max(1, width), sourceHeight / Math.max(1, height));
}

interface CanvasImageRasterOptions {
  image: HTMLImageElement;
  size: () => ImageCanvasSize;
  edit: () => ImageEdit;
  ready: () => boolean;
  active: () => boolean;
  paint: () => void;
}

export function useCanvasImageRaster(options: CanvasImageRasterOptions) {
  const worker = useImageRenderWorker();
  const owner = {};
  const bitmap = shallowRef<ImageBitmap>();
  const error = shallowRef<string>();
  let disposed = false;
  let revision = 0;
  const settle = useDebounceFn(() => request(false), 180);
  const preview = useThrottleFn(
    () => {
      if (disposed || !options.active() || !options.ready()) return;
      request(true);
      void settle();
    },
    100,
    true,
  );
  function update() {
    if (!options.ready()) return;
    if (options.active()) void preview();
    else {
      settle.cancel();
      request(false);
    }
  }
  function request(draft: boolean) {
    if (disposed || !options.ready()) return;
    const current = ++revision;
    const original = options.size();
    const currentEdit = options.edit();
    const ratio = Math.min(
      original.pixelRatio,
      Math.max(1, nativeSourcePixelRatio(options.image, original.width, original.height, currentEdit)),
      Math.sqrt(MAX_RASTER_PIXELS / Math.max(1, original.width * original.height)),
      draft ? 512 / Math.max(original.width, original.height, 1) : Infinity,
    );
    const size = { ...original, pixelRatio: ratio };
    const edit: ImageEdit = {
      ...currentEdit,
      crop: { ...currentEdit.crop },
      adjustments: { ...currentEdit.adjustments },
    };
    void worker
      .render(
        owner,
        async () => ({ image: await createImageBitmap(options.image), size, edit }),
        options.active(),
      )
      .then((next) => {
        if (!next) return undefined;
        if (disposed || current !== revision) {
          next.close();
          return undefined;
        }
        bitmap.value?.close();
        bitmap.value = next;
        error.value = undefined;
        options.paint();
        return undefined;
      })
      .catch((cause) => {
        if (disposed || current !== revision) return;
        error.value = getErrorMessage(cause);
        void logError(`Image raster failed: ${formatErrorDiagnostic(cause)}`);
      });
  }
  function clear() {
    settle.cancel();
    revision++;
    worker.cancel(owner);
    bitmap.value?.close();
    bitmap.value = undefined;
    error.value = undefined;
  }
  onScopeDispose(() => {
    disposed = true;
    clear();
  });
  return { bitmap, error: readonly(error), clear, update };
}
