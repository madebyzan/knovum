import { onKeyStroke, useElementSize, useEventListener } from "@vueuse/core";
import { clamp } from "es-toolkit";
import { computed, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

import {
  ComparisonFrame,
  sameView,
  type ComparisonMode,
  type ComparisonSize,
  type ComparisonView,
} from "../comparison/comparison-view";

export type ComparisonPreset = "fitted" | "actualSize" | "zoom200";

function isShortcutTargetIgnored(event: KeyboardEvent) {
  if (event.metaKey || event.ctrlKey || event.altKey) return true;
  return Boolean(
    (event.target as HTMLElement | null)?.closest(
      "input, textarea, select, button, [contenteditable='true'], [contenteditable='']",
    ),
  );
}

export function useImageComparisonStage(options: {
  readonly stage: MaybeRefOrGetter<HTMLElement | null>;
  readonly mode: () => ComparisonMode;
  readonly holdOriginal: () => boolean;
}) {
  const { width, height } = useElementSize(options.stage);
  const beforeSize = shallowRef<ComparisonSize>();
  const afterSize = shallowRef<ComparisonSize>();
  const view = shallowRef<ComparisonView>();
  const split = shallowRef(0.5);
  const dragging = shallowRef<"split" | "pan">();
  const spacePeek = shallowRef(false);
  let last = { x: 0, y: 0 };

  const paneWidth = computed(() =>
    options.mode() === "sideBySide" ? Math.max(0, Math.floor((width.value - 1) / 2)) : width.value,
  );
  const frame = computed(() =>
    afterSize.value && paneWidth.value > 0 && height.value > 0
      ? new ComparisonFrame({ width: paneWidth.value, height: height.value }, afterSize.value)
      : undefined,
  );

  watch(options.mode, () => {
    spacePeek.value = false;
    view.value = undefined;
  });

  watch(frame, (next) => {
    if (next) view.value = view.value ? next.zoomed(view.value, { x: 0, y: 0 }, 1) : next.fitted;
  });

  const span = computed(() => (frame.value && view.value ? frame.value.span(view.value) : undefined));
  const dividerX = computed(() =>
    span.value ? clamp(split.value * width.value, span.value.left, span.value.right) : 0,
  );
  const pictureStyle = computed(() => {
    if (!view.value || !afterSize.value) return { visibility: "hidden" as const };
    const { scale, x, y } = view.value;
    return {
      width: `${afterSize.value.width}px`,
      height: `${afterSize.value.height}px`,
      transform: `translate(${x}px, ${y}px) scale(${scale})`,
    };
  });
  const peekOriginal = computed(
    () => options.mode() === "split" && (options.holdOriginal() || spacePeek.value),
  );
  const presets = computed(() => {
    if (!frame.value || !view.value) return undefined;
    return {
      fitted: sameView(view.value, frame.value.fitted),
      actualSize: sameView(view.value, frame.value.actualSize),
      zoom200: Math.abs(view.value.scale - 2) < 0.01,
      zoomOut: frame.value.canZoomOut(view.value),
      zoomIn: frame.value.canZoomIn(view.value),
    };
  });

  function showPreset(preset: ComparisonPreset) {
    if (!frame.value) return;
    if (preset === "zoom200") {
      view.value = frame.value.zoomed(
        frame.value.actualSize,
        { x: paneWidth.value / 2, y: height.value / 2 },
        2,
      );
      return;
    }
    view.value = frame.value[preset];
  }

  function panePoint(event: MouseEvent) {
    const target =
      (event.target as Element | null)?.closest("[data-comparison-pane]") ?? toValue(options.stage)!;
    const box = target.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }

  function begin(event: PointerEvent) {
    if (event.button !== 0) return;
    const hitDivider =
      options.mode() === "split" && Boolean((event.target as Element).closest("[data-comparison-divider]"));
    dragging.value = hitDivider ? "split" : "pan";
    last = { x: event.clientX, y: event.clientY };
    toValue(options.stage)?.setPointerCapture(event.pointerId);
    if (hitDivider) move(event);
  }

  function move(event: PointerEvent) {
    const stageElement = toValue(options.stage);
    if (dragging.value === "split" && stageElement && width.value > 0) {
      const box = stageElement.getBoundingClientRect();
      split.value = clamp((event.clientX - box.left) / width.value, 0, 1);
    } else if (dragging.value === "pan" && frame.value && view.value) {
      view.value = frame.value.panned(view.value, event.clientX - last.x, event.clientY - last.y);
      last = { x: event.clientX, y: event.clientY };
    }
  }

  function zoom(event: WheelEvent) {
    if (frame.value && view.value) {
      view.value = frame.value.zoomed(view.value, panePoint(event), Math.exp(-event.deltaY * 0.0015));
    }
  }

  function toggle(event: MouseEvent) {
    if (!frame.value || !view.value) return;
    view.value = presets.value?.fitted
      ? frame.value.zoomed(view.value, panePoint(event), 1 / view.value.scale)
      : frame.value.fitted;
  }

  function step(direction: 1 | -1) {
    if (frame.value && view.value) view.value = frame.value.stepped(view.value, direction);
  }

  function nudge(event: KeyboardEvent) {
    const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!direction || !span.value || width.value <= 0) return;
    event.preventDefault();
    split.value = clamp(dividerX.value / width.value + direction * 0.05, 0, 1);
  }

  function measureBefore(event: Event) {
    const img = event.target as HTMLImageElement;
    beforeSize.value = { width: img.naturalWidth, height: img.naturalHeight };
  }

  function measureAfter(event: Event) {
    const img = event.target as HTMLImageElement;
    afterSize.value = { width: img.naturalWidth, height: img.naturalHeight };
  }

  useEventListener(globalThis, "keydown", (event: KeyboardEvent) => {
    if (
      event.code === "Space" &&
      options.mode() === "split" &&
      !event.repeat &&
      !isShortcutTargetIgnored(event)
    ) {
      event.preventDefault();
      spacePeek.value = true;
    }
  });
  useEventListener(globalThis, "keyup", (event: KeyboardEvent) => {
    if (event.code === "Space") spacePeek.value = false;
  });
  useEventListener(globalThis, "blur", () => (spacePeek.value = false));

  onKeyStroke(["+", "="], (event) => !isShortcutTargetIgnored(event) && step(1), { dedupe: false });
  onKeyStroke("-", (event) => !isShortcutTargetIgnored(event) && step(-1), { dedupe: false });
  onKeyStroke("0", (event) => !isShortcutTargetIgnored(event) && showPreset("fitted"));
  onKeyStroke("1", (event) => !isShortcutTargetIgnored(event) && showPreset("actualSize"));
  onKeyStroke("2", (event) => !isShortcutTargetIgnored(event) && showPreset("zoom200"));

  return {
    width,
    beforeSize,
    afterSize,
    view,
    split,
    dragging,
    span,
    dividerX,
    pictureStyle,
    peekOriginal,
    presets,
    begin,
    move,
    zoom,
    toggle,
    step,
    nudge,
    showPreset,
    measureBefore,
    measureAfter,
  };
}
