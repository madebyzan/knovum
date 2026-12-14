/** Owns DOM pointer capture for one canvas interaction at a time with lost-capture recovery. */
export function createCanvasPointerCapture(onLostCapture?: () => void) {
  let captured:
    | {
        element: Element;
        pointerId: number;
        onLost: (event: Event) => void;
      }
    | undefined;

  function clear() {
    if (!captured) return undefined;
    const active = captured;
    captured = undefined;
    active.element.removeEventListener("lostpointercapture", active.onLost);
    return active;
  }

  function capture(event: PointerEvent) {
    const element = event.currentTarget;
    if (
      !(element instanceof Element) ||
      !element.hasPointerCapture ||
      element.hasPointerCapture(event.pointerId)
    )
      return;
    const pointerId = event.pointerId;
    const onLost = (lostEvent: Event) => {
      if (lostEvent instanceof PointerEvent && lostEvent.pointerId !== pointerId) return;
      if (!captured || captured.pointerId !== pointerId) return;
      clear();
      onLostCapture?.();
    };
    try {
      element.setPointerCapture(pointerId);
    } catch {
      return;
    }
    captured = { element, pointerId, onLost };
    element.addEventListener("lostpointercapture", onLost, { once: true });
  }

  function release() {
    const active = clear();
    if (!active) return;
    if (active.element.hasPointerCapture(active.pointerId)) {
      try {
        active.element.releasePointerCapture(active.pointerId);
      } catch {
        // Ignore release errors when the pointer has already left the target.
      }
    }
  }

  return {
    capture,
    release,
    isCapturing: (pointerId?: number) =>
      Boolean(captured && (pointerId === undefined || captured.pointerId === pointerId)),
    accepts: (pointerId: number) => !captured || captured.pointerId === pointerId,
  };
}
