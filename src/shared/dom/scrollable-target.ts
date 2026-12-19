const SCROLLABLE_SELECTOR = "[data-canvas-scrollable], .overflow-y-auto, .overflow-x-auto, .overflow-auto";

export function isScrollableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element) || target instanceof HTMLCanvasElement) return false;
  return target.closest(SCROLLABLE_SELECTOR) !== null;
}

/**
 * Scrolls only `container` horizontally so `child` is visible, avoiding `scrollIntoView()`
 * which in WebKit can scroll clipped ancestor containers when an offscreen panel overflows.
 */
export function scrollChildIntoHorizontalView(
  container: HTMLElement | null | undefined,
  child: HTMLElement | null | undefined,
): void {
  if (!container || !child) return;
  const containerRect = container.getBoundingClientRect();
  const childRect = child.getBoundingClientRect();
  if (containerRect.width <= 0 || childRect.width <= 0) return;
  if (childRect.left < containerRect.left) {
    container.scrollLeft += childRect.left - containerRect.left;
  } else if (childRect.right > containerRect.right) {
    container.scrollLeft += childRect.right - containerRect.right;
  }
}
