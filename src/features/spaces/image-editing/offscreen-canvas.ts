export function getOffscreenCanvas2dContext(canvas: OffscreenCanvas): OffscreenCanvasRenderingContext2D {
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) {
    throw new Error("OffscreenCanvas 2D rendering is unavailable in this WebKitGTK build");
  }
  return context;
}
