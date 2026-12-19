import {
  computed,
  inject,
  onScopeDispose,
  provide,
  shallowRef,
  toValue,
  watch,
  type MaybeRefOrGetter,
} from "vue";

import { workspaceSidebarKey } from "../../../../shared/contracts/workspace-sidebar";
import { useCanvasSelectionProjection } from "../../canvas/host/use-canvas-selection-projection";
import type { GroundedCitation } from "../../model/knowledge/schema/grounded-citation";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import type { ReaderViewState } from "../../model/reading/reader-navigation-snapshot";
import { openSpaceNode } from "../../session/canvas/selection-actions";
import { registerSpaceSessionParticipant } from "../../session/session-participants";
import {
  buildCitationReaderRequest,
  buildDefaultSourceReaderRequest,
  classifyReadableSource,
  type SourceReaderHost,
  type SourceReaderRequest,
  type SourceReadingTarget,
} from "../../session/source-reader-target";
import { useSpaceStore } from "../../session/space-store";
import {
  createReaderViewStateBridge,
  READER_CITATION_OPEN_KEY,
  READER_VIEW_STATE_BRIDGE_KEY,
} from "./reader-view-state-bridge";
import { SOURCE_READER_NAVIGATE_KEY } from "./source-reader-navigation";

const NARROW_VIEWPORT_WIDTH = 1120;

interface ScopedHistoryState {
  canBack?: boolean | undefined;
  canForward?: boolean | undefined;
}

export interface SourceReaderStateOptions {
  host: SourceReaderHost;
  body: MaybeRefOrGetter<HTMLElement | null>;
  scopedTarget: MaybeRefOrGetter<SourceReadingTarget | undefined>;
  scopedHistory: MaybeRefOrGetter<ScopedHistoryState | undefined>;
  onClose: () => void;
  onNavigate: (nodeId: string) => void;
  onOpenReference: (request: SourceReaderRequest) => void;
  onStepHistory: (delta: -1 | 1) => void;
  onJumpHistory: (index: number) => void;
  onCaptureViewState: (viewState: ReaderViewState) => void;
}

/**
 * Coordinates the Primary Source Reader target, lazy read-surface mounting, view-state bridge,
 * nested citation routing, history navigation, follow-selection mode, and narrow-viewport collapse.
 */
export function useSourceReaderState(options: SourceReaderStateOptions) {
  const isCanvasHost = options.host === "canvas";
  const store = useSpaceStore();
  const workspaceSidebar = inject(workspaceSidebarKey, undefined);
  const { selectedNodes } = useCanvasSelectionProjection(() => store.nodes);
  const viewStateBridge = createReaderViewStateBridge();
  provide(READER_VIEW_STATE_BRIDGE_KEY, viewStateBridge);

  function captureViewState() {
    const captured = viewStateBridge.capture();
    if (!captured) return;
    if (isCanvasHost) store.updatePrimaryViewState(captured);
    else options.onCaptureViewState(captured);
  }

  provide(READER_CITATION_OPEN_KEY, (citation: GroundedCitation) => {
    const request = buildCitationReaderRequest(citation);
    if (!request) return;
    captureViewState();
    if (isCanvasHost) store.openReference(request, { resetStack: true });
    else options.onOpenReference(request);
  });

  provide(SOURCE_READER_NAVIGATE_KEY, (targetNode: SpaceCanvasNode) => {
    captureViewState();
    if (!isCanvasHost) {
      options.onNavigate(targetNode.id);
      return;
    }
    if (classifyReadableSource(targetNode.data)) {
      store.openReference(buildDefaultSourceReaderRequest(targetNode), { resetStack: true });
      return;
    }
    void openSpaceNode(targetNode);
  });

  const target = computed(() => (isCanvasHost ? store.readingTarget : toValue(options.scopedTarget)));
  const sourceNode = computed(() => {
    const nodeId = target.value?.nodeId;
    if (!nodeId) return undefined;
    const node = store.nodeById.get(nodeId);
    return node && !node.hidden ? node : undefined;
  });
  const readerKind = computed(() =>
    sourceNode.value ? classifyReadableSource(sourceNode.value.data) : undefined,
  );
  const activePane = computed(() => {
    if (!readerKind.value) return "info";
    return isCanvasHost ? (target.value?.pane ?? "read") : "read";
  });
  const readMounted = shallowRef(activePane.value === "read");
  const targetQuote = computed(() => target.value?.quote ?? target.value?.locator?.quote?.exact);
  const hasReference = computed(() => isCanvasHost && Boolean(store.referenceTarget));
  const inspectorSheetOpen = computed(() => Boolean(readerKind.value) && activePane.value === "info");
  const canBack = computed(() =>
    isCanvasHost ? store.readingHistoryIndex > 0 : Boolean(toValue(options.scopedHistory)?.canBack),
  );
  const canForward = computed(() =>
    isCanvasHost
      ? store.readingHistoryIndex < store.readingHistory.length - 1
      : Boolean(toValue(options.scopedHistory)?.canForward),
  );

  function close() {
    if (isCanvasHost) store.closeSourceReader();
    else options.onClose();
  }

  function stepHistory(delta: -1 | 1) {
    captureViewState();
    if (isCanvasHost) store.stepReadingHistory(delta);
    else options.onStepHistory(delta);
  }

  function jumpDocumentHistory(index: number) {
    captureViewState();
    options.onJumpHistory(index);
  }

  function promoteReference() {
    captureViewState();
    store.promoteReferenceToPrimary();
  }

  function focusPrimaryFromLoop() {
    captureViewState();
    store.focusPrimaryFromLoopCue();
  }

  function dismissReferenceDrawer() {
    store.closeReferencePanel();
    toValue(options.body)?.focus({ preventScroll: true });
  }

  function closeInspectorSheet() {
    if (inspectorSheetOpen.value) store.setReadingPane("read");
  }

  if (isCanvasHost) {
    const unregisterPersistence = registerSpaceSessionParticipant({
      phase: "persistence",
      commit: () => {
        captureViewState();
        return Promise.resolve();
      },
    });
    onScopeDispose(unregisterPersistence);
  }

  watch(
    [target, sourceNode],
    ([currentTarget, currentNode]) => {
      if (isCanvasHost && store.loading) return;
      if (currentTarget && !currentNode) close();
    },
    { flush: "post" },
  );

  watch(
    () => target.value?.nonce,
    (nonce) => {
      if (
        nonce !== undefined &&
        workspaceSidebar?.pinned.value &&
        globalThis.innerWidth < NARROW_VIEWPORT_WIDTH
      ) {
        workspaceSidebar.collapse();
      }
    },
    { immediate: true },
  );

  watch([() => sourceNode.value?.id, activePane], ([id, pane], prev) => {
    if (id !== prev?.[0]) readMounted.value = pane === "read";
    else if (pane === "read") readMounted.value = true;
  });

  if (isCanvasHost) {
    watch(selectedNodes, (nodes) => {
      if (!store.readingFollowsSelection || !target.value || nodes.length !== 1) return;
      const candidate = nodes[0]!;
      if (candidate.id === sourceNode.value?.id) return;
      store.openSourceReader({
        nodeId: candidate.id,
        pane: classifyReadableSource(candidate.data) ? "read" : "info",
      });
    });
  }

  return {
    store,
    target,
    sourceNode,
    readerKind,
    activePane,
    readMounted,
    targetQuote,
    hasReference,
    inspectorSheetOpen,
    canBack,
    canForward,
    captureViewState,
    close,
    stepHistory,
    jumpDocumentHistory,
    promoteReference,
    focusPrimaryFromLoop,
    dismissReferenceDrawer,
    closeInspectorSheet,
  };
}
