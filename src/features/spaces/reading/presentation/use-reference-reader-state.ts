import { computed, nextTick, onScopeDispose, provide, toValue, watch, type MaybeRefOrGetter } from "vue";
import { useI18n } from "vue-i18n";

import type { GroundedCitation } from "../../model/knowledge/schema/grounded-citation";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import {
  describeReaderSnapshotLocation,
  formatReaderSnapshotLocation,
} from "../../model/reading/reader-navigation-snapshot";
import { openSpaceNode, revealSpaceNode } from "../../session/canvas/selection-actions";
import { registerSpaceSessionParticipant } from "../../session/session-participants";
import {
  buildCitationReaderRequest,
  buildDefaultSourceReaderRequest,
  classifyReadableSource,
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

export interface ReferenceReaderCallbacks {
  readerRoot?: MaybeRefOrGetter<HTMLElement | null | undefined>;
  onPromoteToPrimary: () => void;
  onClose: () => void;
}

function resolveHistoryStepDelta(event: KeyboardEvent): -1 | 1 | 0 {
  if (event.altKey) {
    if (event.key === "ArrowLeft") return -1;
    if (event.key === "ArrowRight") return 1;
  }
  if (event.metaKey) {
    if (event.key === "[") return -1;
    if (event.key === "]") return 1;
  }
  return 0;
}

/** Coordinates the Reference Reader stack, view-state capture, nested citation routing, focus, and keyboard navigation. */
export function useReferenceReaderState(callbacks: ReferenceReaderCallbacks) {
  const { t } = useI18n();
  const store = useSpaceStore();
  const viewStateBridge = createReaderViewStateBridge();
  provide(READER_VIEW_STATE_BRIDGE_KEY, viewStateBridge);

  function captureViewState() {
    const captured = viewStateBridge.capture();
    if (captured) store.updateReferenceViewState(captured);
  }

  const unregisterPersistence = registerSpaceSessionParticipant({
    phase: "persistence",
    commit: () => {
      captureViewState();
      return Promise.resolve();
    },
  });
  onScopeDispose(unregisterPersistence);

  provide(READER_CITATION_OPEN_KEY, (citation: GroundedCitation) => {
    const request = buildCitationReaderRequest(citation);
    if (!request) return;
    captureViewState();
    store.openReference(request);
  });

  provide(SOURCE_READER_NAVIGATE_KEY, (targetNode: SpaceCanvasNode) => {
    if (classifyReadableSource(targetNode.data)) {
      captureViewState();
      store.openReference(buildDefaultSourceReaderRequest(targetNode));
      return;
    }
    void openSpaceNode(targetNode);
  });

  const target = computed(() => store.referenceTarget);
  const sourceNode = computed(() => {
    const nodeId = target.value?.nodeId;
    if (!nodeId) return undefined;
    const node = store.nodeById.get(nodeId);
    return node && !node.hidden ? node : undefined;
  });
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
  const locationChip = computed(() =>
    target.value ? formatReaderSnapshotLocation(target.value) : undefined,
  );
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
      toValue(callbacks.readerRoot)?.focus({ preventScroll: true });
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
    const delta = resolveHistoryStepDelta(event);
    if ((delta === -1 && canBack.value) || (delta === 1 && canForward.value)) {
      event.preventDefault();
      event.stopPropagation();
      stepHistory(delta);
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
    captureViewState,
    stepHistory,
    jumpHistory,
    promoteToPrimary,
    locateOnCanvas,
    onKeyDown,
  };
}
