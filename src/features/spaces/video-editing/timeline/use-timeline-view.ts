import { useEventListener, useResizeObserver } from "@vueuse/core";
import { computed, nextTick, onScopeDispose, shallowRef } from "vue";

import { isTopmostAt, type ViewportPoint } from "../../../../shared/ui/use-pointer-drag";
import type { VideoEditProject } from "../project";
import { projectDurationMs } from "../timing";
import {
  clampPxPerSecond,
  fitPxPerSecond,
  pxToTime,
  scrollToReveal,
  tickStepMs,
  TIMELINE_GUTTER_PX,
  timelineWidth,
  timeToTimelineX,
  visibleTicks,
  zoomAroundPointer,
} from "./scale";

interface TimelineViewOptions {
  project: () => VideoEditProject | undefined;
  playheadMs?: () => number;
  /** Per-frame playback position; following the playhead must not re-render the lanes. */
  subscribe: (listener: (timeMs: number, playing: boolean) => void) => () => void;
}

/**
 * Owns the timeline viewport: a pixels-per-second scale, the scroll window, ruler ticks, zooming
 * around the pointer (or visible playhead) and following the playhead during playback.
 */
export function useTimelineView(options: TimelineViewOptions) {
  const viewport = shallowRef<HTMLElement | null>(null);
  const surface = shallowRef<HTMLElement | null>(null);
  const viewportWidth = shallowRef(0);
  const scrollLeft = shallowRef(0);
  const pxPerSecond = shallowRef(60);
  let userScaled = false;

  const durationMs = computed(() => {
    const project = options.project();
    return project ? projectDurationMs(project) : 0;
  });
  const contentWidth = computed(() =>
    Math.max(
      viewportWidth.value,
      timelineWidth(durationMs.value, pxPerSecond.value) + TIMELINE_GUTTER_PX * 2,
    ),
  );
  const tickStep = computed(() => tickStepMs(pxPerSecond.value));
  const ticks = computed(() =>
    visibleTicks({
      pxPerSecond: pxPerSecond.value,
      scrollLeft: scrollLeft.value,
      viewportWidth: viewportWidth.value,
      durationMs: durationMs.value,
    }),
  );
  /** Time window on screen, so lanes only decode thumbnails and waveforms that are visible. */
  const visible = computed(() => ({
    fromMs: pxToTime(Math.max(0, scrollLeft.value - viewportWidth.value / 2), pxPerSecond.value),
    toMs: pxToTime(scrollLeft.value + viewportWidth.value * 1.5, pxPerSecond.value),
  }));

  useResizeObserver(viewport, ([entry]) => {
    // Ignore 0px notifications emitted when a pooled editor tab hides via `display: none`.
    const nextWidth = entry?.contentRect.width ?? 0;
    if (nextWidth <= 0) return;
    viewportWidth.value = nextWidth;
    if (!userScaled) fit();
  });
  useEventListener(viewport, "scroll", () => {
    scrollLeft.value = viewport.value?.scrollLeft ?? 0;
  });
  onScopeDispose(
    options.subscribe((timeMs, playing) => {
      const element = viewport.value;
      if (!element || !playing) return;
      const target = scrollToReveal({
        timeMs,
        pxPerSecond: pxPerSecond.value,
        scrollLeft: element.scrollLeft,
        viewportWidth: viewportWidth.value,
      });
      if (Math.abs(element.scrollLeft - target) >= 1) {
        element.scrollLeft = target;
      }
    }),
  );

  function fit() {
    pxPerSecond.value = fitPxPerSecond(
      durationMs.value,
      Math.max(1, viewportWidth.value - TIMELINE_GUTTER_PX * 2),
    );
    userScaled = false;
    void nextTick(() => {
      if (viewport.value) viewport.value.scrollLeft = 0;
    });
  }

  function defaultZoomAnchorX() {
    if (options.playheadMs) {
      const playheadX = timeToTimelineX(options.playheadMs(), pxPerSecond.value) - scrollLeft.value;
      if (playheadX >= 0 && playheadX <= viewportWidth.value) return playheadX;
    }
    return viewportWidth.value / 2;
  }

  function zoom(factor: number, pointerX = defaultZoomAnchorX()) {
    const next = zoomAroundPointer({
      pxPerSecond: pxPerSecond.value,
      factor,
      scrollLeft: scrollLeft.value,
      pointerX,
    });
    pxPerSecond.value = next.pxPerSecond;
    userScaled = true;
    void nextTick(() => {
      if (viewport.value) viewport.value.scrollLeft = next.scrollLeft;
    });
  }

  /** Ctrl/Cmd plus wheel zooms around the pointer; a plain wheel scrolls the lanes. */
  function onWheel(event: WheelEvent) {
    if (!(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    const bounds = viewport.value?.getBoundingClientRect();
    zoom(event.deltaY < 0 ? 1.15 : 1 / 1.15, bounds ? event.clientX - bounds.left : undefined);
  }

  function timeAt(event: { clientX: number }) {
    const element = surface.value;
    if (!element) return 0;
    return Math.max(
      0,
      pxToTime(event.clientX - element.getBoundingClientRect().left - TIMELINE_GUTTER_PX, pxPerSecond.value),
    );
  }

  /** The time under a viewport point while the timeline is what the pointer is over there. */
  function timeAtPoint(point: ViewportPoint) {
    return isTopmostAt(viewport.value, point) ? timeAt({ clientX: point.x }) : undefined;
  }

  return {
    viewport,
    surface,
    timeAt,
    timeAtPoint,
    viewportWidth,
    scrollLeft,
    pxPerSecond,
    contentWidth,
    durationMs,
    tickStep,
    ticks,
    visible,
    fit,
    zoom,
    setPxPerSecond: (value: number) => {
      pxPerSecond.value = clampPxPerSecond(value);
      userScaled = true;
    },
    onWheel,
    reveal(timeMs: number) {
      const element = viewport.value;
      if (!element) return;
      element.scrollLeft = scrollToReveal({
        timeMs,
        pxPerSecond: pxPerSecond.value,
        scrollLeft: element.scrollLeft,
        viewportWidth: viewportWidth.value,
      });
    },
  };
}
