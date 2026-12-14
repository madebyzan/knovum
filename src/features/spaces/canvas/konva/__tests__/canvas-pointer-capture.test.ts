import { describe, expect, it, vi } from "vitest";

import { createCanvasPointerCapture } from "../interaction/canvas-pointer-capture";

describe("createCanvasPointerCapture", () => {
  it("releases capture and invokes onLostCapture when the browser drops pointer capture", () => {
    const onLostCapture = vi.fn<() => void>();
    const capture = createCanvasPointerCapture(onLostCapture);
    const element = document.createElement("div");
    let capturedId: number | undefined;
    element.setPointerCapture = vi.fn<(id: number) => void>((id) => {
      capturedId = id;
    });
    element.releasePointerCapture = vi.fn<(id: number) => void>((id) => {
      if (capturedId === id) capturedId = undefined;
    });
    element.hasPointerCapture = vi.fn<(id: number) => boolean>((id) => capturedId === id);

    capture.capture({ currentTarget: element, pointerId: 7 } as unknown as PointerEvent);
    expect(capture.isCapturing(7)).toBe(true);
    expect(capture.accepts(7)).toBe(true);
    expect(capture.accepts(8)).toBe(false);

    element.dispatchEvent(new Event("lostpointercapture"));

    expect(onLostCapture).toHaveBeenCalledTimes(1);
    expect(capture.isCapturing()).toBe(false);
    expect(capture.accepts(8)).toBe(true);
  });

  it("does not stick in captured state when setPointerCapture throws", () => {
    const capture = createCanvasPointerCapture();
    const element = document.createElement("div");
    element.hasPointerCapture = () => false;
    element.setPointerCapture = () => {
      throw new DOMException("No active pointer", "NotFoundError");
    };

    capture.capture({ currentTarget: element, pointerId: 3 } as unknown as PointerEvent);
    expect(capture.isCapturing()).toBe(false);
    expect(capture.accepts(9)).toBe(true);
  });
});
