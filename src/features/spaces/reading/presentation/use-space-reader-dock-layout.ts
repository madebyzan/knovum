import { useElementSize } from "@vueuse/core";
import {
  computed,
  inject,
  onScopeDispose,
  shallowRef,
  toValue,
  watch,
  type MaybeRefOrGetter,
  type Ref,
} from "vue";

import { workspaceLayoutMotionKey } from "../../../../shared/contracts/workspace-layout-motion";
import {
  REFERENCE_SPLIT_MIN_WIDTH_PX,
  SOURCE_READER_SPLIT_WIDTH_MAX,
  SOURCE_READER_SPLIT_WIDTH_MIN,
  SOURCE_READER_WIDTH_MAX,
  SOURCE_READER_WIDTH_MIN,
} from "../../session/source-reader-target";
import { useSpaceStore } from "../../session/space-store";

interface SpaceReaderDockLayoutOptions {
  stageRoot: Ref<HTMLElement | null>;
  workspaceVisible: MaybeRefOrGetter<boolean>;
}

/**
 * Coordinates SpaceReaderDock mount persistence, split/focus width bounds, transition suppression
 * across Space/tab switches, and occluded-canvas clipping behind the dock.
 */
export function useSpaceReaderDockLayout(options: SpaceReaderDockLayoutOptions) {
  const store = useSpaceStore();
  const layoutAnimating = inject(workspaceLayoutMotionKey, undefined);
  const { width: measuredStageWidthPx } = useElementSize(options.stageRoot);
  const stageWidthPx = shallowRef(measuredStageWidthPx.value);
  watch(
    [measuredStageWidthPx, () => layoutAnimating?.value ?? false],
    ([width, animating]) => {
      if (!animating) stageWidthPx.value = width;
    },
    { flush: "sync", immediate: true },
  );

  const readerInsetPx = shallowRef(0);
  const readerHostMounted = shallowRef(Boolean(store.readingTarget));
  watch(
    () => store.readingTarget,
    (target) => {
      if (target) readerHostMounted.value = true;
    },
    { flush: "sync" },
  );

  const publishWorkbenchOpen = computed(() => Boolean(store.publishTargetNodeIds?.length));
  const readerMounted = computed(() => readerHostMounted.value || Boolean(store.readingTarget));
  const readerActive = computed(
    () =>
      Boolean(toValue(options.workspaceVisible)) &&
      Boolean(store.readingTarget) &&
      store.workbench.canvas &&
      !publishWorkbenchOpen.value,
  );
  const readerFocused = computed(() => readerActive.value && store.readerFocusMode);
  const referenceActive = computed(() => readerActive.value && Boolean(store.referenceTarget));
  const readerMinWidth = computed(() =>
    readerFocused.value
      ? 100
      : referenceActive.value
        ? SOURCE_READER_SPLIT_WIDTH_MIN
        : SOURCE_READER_WIDTH_MIN,
  );
  const readerMaxWidth = computed(() =>
    readerFocused.value
      ? 100
      : referenceActive.value
        ? SOURCE_READER_SPLIT_WIDTH_MAX
        : SOURCE_READER_WIDTH_MAX,
  );
  const readerTargetWidth = computed(() =>
    readerFocused.value ? 100 : referenceActive.value ? store.splitReaderWidth : store.readerWidth,
  );
  const canSplitReference = computed(
    () =>
      stageWidthPx.value === 0 ||
      (stageWidthPx.value * readerTargetWidth.value) / 100 >= REFERENCE_SPLIT_MIN_WIDTH_PX,
  );

  const suppressReaderTransition = shallowRef(false);
  let restoreTransitionFrameA: number | undefined;
  let restoreTransitionFrameB: number | undefined;

  function cancelTransitionRestore() {
    if (restoreTransitionFrameA !== undefined) {
      cancelAnimationFrame(restoreTransitionFrameA);
      restoreTransitionFrameA = undefined;
    }
    if (restoreTransitionFrameB !== undefined) {
      cancelAnimationFrame(restoreTransitionFrameB);
      restoreTransitionFrameB = undefined;
    }
  }

  watch(
    [
      () => store.activeSpaceId,
      () => store.workbench.canvas,
      () => publishWorkbenchOpen.value,
      () => Boolean(toValue(options.workspaceVisible)),
    ],
    () => {
      suppressReaderTransition.value = true;
      cancelTransitionRestore();
      // Double-rAF guarantees WebKit commits one painted frame with transitions disabled before re-enabling.
      restoreTransitionFrameA = requestAnimationFrame(() => {
        restoreTransitionFrameA = undefined;
        restoreTransitionFrameB = requestAnimationFrame(() => {
          restoreTransitionFrameB = undefined;
          suppressReaderTransition.value = false;
        });
      });
    },
    { flush: "sync" },
  );
  onScopeDispose(cancelTransitionRestore);

  function handleReaderResize(size: number) {
    if (readerFocused.value) return;
    if (referenceActive.value) store.setSplitReaderWidth(size);
    else store.setReaderWidth(size);
  }

  const relatedRailVisible = computed(
    () =>
      Boolean(store.readingTarget) &&
      !store.readerFocusMode &&
      !store.referenceTarget &&
      !store.loading &&
      store.surface.kind !== "library" &&
      store.surface.kind !== "publishing" &&
      !publishWorkbenchOpen.value,
  );
  const canvasLeftInsetPx = computed(() =>
    readerActive.value && !readerFocused.value ? readerInsetPx.value : 0,
  );
  const canvasClipStyle = computed(() => {
    if (suppressReaderTransition.value || layoutAnimating?.value) return undefined;
    const inset = canvasLeftInsetPx.value;
    if (inset <= 24) return undefined;
    return { clipPath: `inset(0 0 0 calc(var(--workspace-leading-edge, 0px) + ${inset - 24}px))` };
  });

  return {
    stageWidthPx,
    readerInsetPx,
    readerMounted,
    readerActive,
    readerFocused,
    readerMinWidth,
    readerMaxWidth,
    readerTargetWidth,
    canSplitReference,
    suppressReaderTransition,
    relatedRailVisible,
    canvasLeftInsetPx,
    canvasClipStyle,
    handleReaderResize,
  };
}
