import { useEventListener, useRafFn } from "@vueuse/core";
import { computed, nextTick, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

import {
  headingActivationLine,
  isScrolledNearBottom,
  resolveActiveHeadingId,
} from "../../model/reading/heading-activation";

const SCROLL_TOP_OFFSET = 24;

interface ReaderActiveAnchorOptions {
  scroller: MaybeRefOrGetter<HTMLElement | null | undefined>;
  selector: string;
  keyOf: (el: HTMLElement, index: number) => string | undefined;
  validIds: MaybeRefOrGetter<readonly string[]>;
  sourceKey: MaybeRefOrGetter<unknown>;
  enabled?: MaybeRefOrGetter<boolean>;
}

function isNearBottom(host: HTMLElement): boolean {
  return host.scrollHeight > host.clientHeight && isScrolledNearBottom(host);
}

interface CachedAnchor {
  key: string;
  element: HTMLElement;
}

function collectCachedAnchors(
  host: HTMLElement,
  validSet: ReadonlySet<string>,
  options: Pick<ReaderActiveAnchorOptions, "selector" | "keyOf">,
): CachedAnchor[] {
  const elements = host.querySelectorAll<HTMLElement>(options.selector);
  const anchors: CachedAnchor[] = [];
  for (let index = 0; index < elements.length; index += 1) {
    const element = elements[index]!;
    const key = options.keyOf(element, index);
    if (key && validSet.has(key)) anchors.push({ key, element });
  }
  return anchors;
}

/**
 * Binary-searches sorted cached anchors for the last heading whose top edge has crossed
 * `activationLine`, reducing per-scroll-frame layout reads from O(N) to O(log N).
 */
function findLastCrossedAnchor(anchors: readonly CachedAnchor[], activationLine: number): string | undefined {
  let low = 0;
  let high = anchors.length - 1;
  let foundIndex = -1;
  while (low <= high) {
    const mid = (low + high) >>> 1;
    if (anchors[mid]!.element.getBoundingClientRect().top <= activationLine) {
      foundIndex = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return foundIndex >= 0 ? anchors[foundIndex]!.key : undefined;
}

function resolveActiveId(
  host: HTMLElement,
  valid: readonly string[],
  anchors: readonly CachedAnchor[],
): string | undefined {
  const nearBottom = isNearBottom(host);
  let current: string | undefined;
  if (!nearBottom && anchors.length > 0) {
    const activationLine = headingActivationLine(host.getBoundingClientRect().top, host.clientHeight);
    current = findLastCrossedAnchor(anchors, activationLine);
  }
  return resolveActiveHeadingId({ nearBottom, orderedIds: valid, activeId: current });
}

/**
 * Tracks the active heading inside a reading scroller and provides smooth, container-scoped
 * navigation. Programmatic jumps pin the chosen item immediately so clicking near the bottom of a
 * document never snaps back to an earlier heading; manual scrolling releases the pin seamlessly.
 */
export function useReaderActiveAnchor(options: ReaderActiveAnchorOptions) {
  const activeId = shallowRef<string>();
  const validList = computed(() => toValue(options.validIds));
  const validSet = computed(() => new Set(validList.value));
  let pinnedId: string | undefined;
  let cachedAnchors: CachedAnchor[] = [];
  let cacheDirty = true;

  function ensureAnchors(host: HTMLElement): readonly CachedAnchor[] {
    if (
      cacheDirty ||
      cachedAnchors.length === 0 ||
      cachedAnchors.some((anchor) => !anchor.element.isConnected)
    ) {
      cachedAnchors = collectCachedAnchors(host, validSet.value, options);
      cacheDirty = false;
    }
    return cachedAnchors;
  }

  function sync() {
    if (pinnedId !== undefined || (options.enabled !== undefined && !toValue(options.enabled))) return;
    const host = toValue(options.scroller);
    const valid = validList.value;
    const resolved = host && valid.length ? resolveActiveId(host, valid, ensureAnchors(host)) : undefined;
    if (activeId.value !== resolved) activeId.value = resolved;
  }

  const syncRaf = useRafFn(sync, { immediate: false, once: true });

  function scheduleSync() {
    if (pinnedId === undefined) syncRaf.resume();
  }

  function releasePin() {
    if (pinnedId === undefined) return;
    pinnedId = undefined;
    scheduleSync();
  }

  function scrollTo(id: string, element: HTMLElement | null | undefined) {
    const host = toValue(options.scroller);
    pinnedId = id;
    activeId.value = id;
    if (!host || !element) return;
    const offset = element.getBoundingClientRect().top - host.getBoundingClientRect().top;
    const top = Math.max(0, host.scrollTop + offset - SCROLL_TOP_OFFSET);
    host.scrollTo({ top, behavior: "smooth" });
  }

  const scrollerGetter = () => toValue(options.scroller);
  useEventListener(scrollerGetter, "scroll", scheduleSync, { passive: true });
  useEventListener(scrollerGetter, "wheel", releasePin, { passive: true });
  useEventListener(scrollerGetter, "pointerdown", releasePin, { passive: true });
  useEventListener(scrollerGetter, "touchstart", releasePin, { passive: true });

  watch(
    [scrollerGetter, () => toValue(options.sourceKey), validList],
    async () => {
      pinnedId = undefined;
      cacheDirty = true;
      await nextTick();
      sync();
    },
    { immediate: true, flush: "post" },
  );

  return { activeId, scrollTo, sync };
}
