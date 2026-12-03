/**
 * The one product rule for "which heading is active": the reader rail and the editor outline walk
 * different trees, so only the thresholds and the fallback live here.
 */
const ACTIVATION_MAX_PX = 128;
const ACTIVATION_VIEWPORT_RATIO = 0.22;
const NEAR_BOTTOM_PX = 8;

interface ScrollableExtent {
  scrollHeight: number;
  scrollTop: number;
  clientHeight: number;
}

/** The line a heading has to cross to become active, measured from the scroll root's top edge. */
export function headingActivationLine(rootTop: number, clientHeight: number): number {
  return rootTop + Math.min(ACTIVATION_MAX_PX, clientHeight * ACTIVATION_VIEWPORT_RATIO);
}

export function isScrolledNearBottom(host: ScrollableExtent): boolean {
  return host.scrollHeight - host.scrollTop - host.clientHeight < NEAR_BOTTOM_PX;
}

/** Near the end the last heading wins; otherwise the active one, falling back to the first. */
export function resolveActiveHeadingId<Id>(outcome: {
  nearBottom: boolean;
  orderedIds: readonly Id[];
  activeId: Id | undefined;
}): Id | undefined {
  if (outcome.nearBottom) return outcome.orderedIds.at(-1);
  return outcome.activeId ?? outcome.orderedIds[0];
}
