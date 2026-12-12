import { computed, nextTick, provide, toValue, watch, type MaybeRefOrGetter } from "vue";
import { useI18n } from "vue-i18n";

import { groundedCitationNavigationTarget } from "../../model/knowledge/grounded-citation";
import type { GroundedCitation } from "../../model/knowledge/schema/grounded-citation";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import {
  describeReaderSnapshotLocation,
  formatReaderSnapshotLocation,
} from "../../model/reading/reader-navigation-snapshot";
import { openSpaceNode, revealSpaceNode } from "../../session/canvas/selection-actions";
import {
  buildSourceReaderLocator,
  classifyReadableSource,
  defaultSourceLocation,
} from "../../session/source-reader-target";
import { useSpaceStore } from "../../session/space-store";
import { useReadingChunks } from "../use-reading-chunks";
import {
  createReaderViewStateBridge,
  READER_CITATION_OPEN_KEY,
  READER_VIEW_STATE_BRIDGE_KEY,
} from "./reader-view-state-bridge";
import { SOURCE_READER_NAVIGATE_KEY } from "./source-reader-navigation";

const COMPACT_HEADER_LOCATION_MAX_LEN = 16;

export interface ReferencePanelCallbacks {
  panelRoot?: MaybeRefOrGetter<HTMLElement | null | undefined>;
  onPromoteToPrimary: () => void;
  onClose: () => void;
}

/** Coordinates the Reference Panel stack, view-state capture, nested citation routing, focus, and keyboard navigation. */
export function useReferencePanelState(callbacks: ReferencePanelCallbacks) {
  const { t } = useI18n();
  const store = useSpaceStore();
  const viewStateBridge = createReaderViewStateBridge();
  provide(READER_VIEW_STATE_BRIDGE_KEY, viewStateBridge);

  function captureViewState() {
    const captured = viewStateBridge.capture();
    if (captured) store.updateReferenceViewState(captured);
  }

  provide(READER_CITATION_OPEN_KEY, (citation: GroundedCitation) => {
    const resolved = groundedCitationNavigationTarget(citation);
    if (!resolved) return;
    captureViewState();
    store.openReference({
      nodeId: resolved.target.nodeId,
      nodeTitle: resolved.target.nodeTitle,
      locator: resolved.target.locator,
      quote: resolved.target.text ?? resolved.target.locator.quote?.exact,
      citationState: resolved.citationState,
      pane: "read",
    });
  });

  provide(SOURCE_READER_NAVIGATE_KEY, (targetNode: SpaceCanvasNode) => {
    if (classifyReadableSource(targetNode.data)) {
      captureViewState();
      store.openReference({
        nodeId: targetNode.id,
        nodeTitle: targetNode.data.title,
        locator: buildSourceReaderLocator(targetNode.data, defaultSourceLocation(targetNode.data)),
        pane: "read",
      });
      return;
    }
    void openSpaceNode(targetNode);
  });

  const target = computed(() => store.referenceTarget);
  const sourceNode = computed(() =>
    target.value ? store.nodes.find((node) => node.id === target.value?.nodeId && !node.hidden) : undefined,
  );
  const readerKind = computed(() =>
    sourceNode.value ? classifyReadableSource(sourceNode.value.data) : undefined,
  );
  const targetQuote = computed(() => target.value?.quote ?? target.value?.locator?.quote?.exact);
  const displayTitle = computed(
    () =>
      sourceNode.value?.data.title.trim() ||
      target.value?.nodeTitle?.trim() ||
      t("spaces.inspector.reader.referenceUnavailableTitle"),
  );
  const locationChip = computed(() => (target.value ? formatReaderSnapshotLocation(target.value) : undefined));
  /** Only compact structured coordinates (e.g. p.27, #3, 01:32) sit inline in the header so prose headings never crowd the title. */
  const compactLocationChip = computed(() => {
    const label = locationChip.value;
    return label && label.length <= COMPACT_HEADER_LOCATION_MAX_LEN ? label : undefined;
  });
  const headerTitleTooltip = computed(() =>
    locationChip.value ? `${displayTitle.value} · ${locationChip.value}` : displayTitle.value,
  );
  const canBack = computed(() => store.referenceHistoryIndex > 0);
  const canForward = computed(() => store.referenceHistoryIndex < store.referenceHistory.length - 1);
  const loopLocation = computed(() =>
    store.referenceLoopCue ? describeReaderSnapshotLocation(store.referenceLoopCue) : undefined,
  );
  const readingChunks = useReadingChunks(
    () => store.activeSpaceId,
    sourceNode,
    computed(() => readerKind.value),
  );

  watch(
    () => target.value?.nonce,
    async (nonce) => {
      if (nonce === undefined) return;
      await nextTick();
      toValue(callbacks.panelRoot)?.focus({ preventScroll: true });
    },
    { immediate: true, flush: "post" },
  );

  function stepHistory(delta: -1 | 1) {
    captureViewState();
    store.stepReferenceHistory(delta);
  }

  function jumpHistory(index: number) {
    captureViewState();
    store.jumpReferenceHistory(index);
  }

  function promoteToPrimary() {
    captureViewState();
    callbacks.onPromoteToPrimary();
  }

  function locateOnCanvas() {
    if (!sourceNode.value) return;
    revealSpaceNode(sourceNode.value.id, "focus");
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      callbacks.onClose();
      return;
    }
    const isBack = (event.altKey && event.key === "ArrowLeft") || (event.metaKey && event.key === "[");
    const isForward = (event.altKey && event.key === "ArrowRight") || (event.metaKey && event.key === "]");
    if (isBack && canBack.value) {
      event.preventDefault();
      event.stopPropagation();
      stepHistory(-1);
    } else if (isForward && canForward.value) {
      event.preventDefault();
      event.stopPropagation();
      stepHistory(1);
    }
  }

  return {
    store,
    target,
    sourceNode,
    readerKind,
    targetQuote,
    displayTitle,
    compactLocationChip,
    headerTitleTooltip,
    canBack,
    canForward,
    loopLocation,
    readingChunks,
    stepHistory,
    jumpHistory,
    promoteToPrimary,
    locateOnCanvas,
    onKeyDown,
  };
}
