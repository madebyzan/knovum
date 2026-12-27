<script setup lang="ts">
import { isEqual } from "es-toolkit";
import {
  computed,
  inject,
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  provide,
  shallowRef,
  useTemplateRef,
} from "vue";

import { overlayScopeVisibleKey } from "../../../../shared/contracts/overlay-scope-visibility";
import { pdfDocumentPath } from "../../assets/file-presentation";
import SpaceCitationPreview from "../../canvas/host/citations/SpaceCitationPreview.vue";
import {
  CONTENT_KIND_DESCRIPTORS,
  resolveReadingSurfaceKey,
  type ReadingSurfaceKey,
} from "../../model/content-kind-registry";
import type { KnowledgeLocator } from "../../model/knowledge/schema/chunk";
import type { KnowledgeChunk } from "../../model/knowledge/schema/persisted-chunk";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import type { ReaderViewState } from "../../model/reading/reader-navigation-snapshot";
import type { SourceReaderKind } from "../../session/source-reader-target";
import { isSpreadsheetPayload } from "../spreadsheet-sheet-projection";
import { createReaderViewStateBridge, READER_VIEW_STATE_BRIDGE_KEY } from "./reader-view-state-bridge";
import { READING_SURFACE_COMPONENTS } from "./reading-surface-registry";
import type { SurfaceSelectionState } from "./use-reader-selection";
import { useReadingCitations } from "./use-reading-citations";

const props = withDefaults(
  defineProps<{
    node: SpaceCanvasNode;
    kind: SourceReaderKind;
    chunks: readonly KnowledgeChunk[];
    loading: boolean;
    recognizedPdfPages: ReadonlyMap<number, readonly string[]>;
    recognizedText: (resourceId: string) => string | undefined;
    locator?: KnowledgeLocator | undefined;
    locateNonce?: number | undefined;
    quote?: string | undefined;
    viewState?: ReaderViewState | undefined;
    autoplay?: boolean;
    active?: boolean;
    visible?: boolean;
  }>(),
  { autoplay: false, active: true, visible: true },
);

const surfaceActivated = shallowRef(true);
const surfaceRoot = useTemplateRef<HTMLElement>("surfaceRoot");

/**
 * Each kept-alive reading surface owns a private view-state bridge and forwards to the host
 * bridge only while activated, so cached surfaces in `<KeepAlive>` never overwrite each other's
 * capture handler when switching between Spaces.
 */
const parentViewStateBridge = inject(READER_VIEW_STATE_BRIDGE_KEY, undefined);
const localViewStateBridge = createReaderViewStateBridge();
provide(READER_VIEW_STATE_BRIDGE_KEY, localViewStateBridge);
let unregisterFromParentBridge: (() => void) | undefined;

function attachParentBridge() {
  unregisterFromParentBridge?.();
  unregisterFromParentBridge = parentViewStateBridge?.registerCapture(() => localViewStateBridge.capture());
}

function detachParentBridge() {
  unregisterFromParentBridge?.();
  unregisterFromParentBridge = undefined;
}

attachParentBridge();

const emit = defineEmits<{
  pdfPageChange: [page: number];
  surfaceSelection: [state: SurfaceSelectionState | undefined];
}>();

const pdfPath = computed(() => pdfDocumentPath(props.node.data));
const pdfTargetPage = computed(() =>
  props.locator?.location.kind === "pdf" ? props.locator.location.page : undefined,
);
const isSpreadsheet = computed(() => isSpreadsheetPayload(props.node.data));
const fileReadingCitations = useReadingCitations(() =>
  props.node.data.kind === "file" ? props.node : undefined,
);

const surfaceKey = computed<ReadingSurfaceKey>(() =>
  resolveReadingSurfaceKey(props.kind, props.node.data.kind, {
    hasPdfPath: Boolean(pdfPath.value),
    isSpreadsheet: isSpreadsheet.value,
  }),
);

/**
 * WebKit resets `scrollTop`/`scrollLeft` to 0 whenever Vue `<KeepAlive>` detaches a subtree from
 * the DOM. Snapshot non-zero scrollable containers via bounded container traversal (skipping
 * heavy text/annotation/SVG subtrees and PDF surfaces, which manage their own viewport scroll).
 */
const MAX_SCROLL_SCAN_DEPTH = 6;
const SKIP_SCROLL_SCAN_TAGS = new Set(["SVG", "CANVAS", "IMG", "VIDEO", "AUDIO", "SPAN", "P", "A", "CODE"]);
let savedScrollPositions: Array<{ el: HTMLElement; top: number; left: number }> = [];
let restoreScrollFrame: number | undefined;

function captureDescendantScrolls() {
  if (surfaceKey.value === "pdf") {
    savedScrollPositions = [];
    return;
  }
  const root = surfaceRoot.value;
  if (!root) return;
  const snapshots: Array<{ el: HTMLElement; top: number; left: number }> = [];
  const stack: Array<{ el: HTMLElement; depth: number }> = [{ el: root, depth: 0 }];
  while (stack.length > 0) {
    const { el, depth } = stack.pop()!;
    if (el.scrollTop > 0 || el.scrollLeft > 0) {
      snapshots.push({ el, top: el.scrollTop, left: el.scrollLeft });
    }
    if (depth >= MAX_SCROLL_SCAN_DEPTH) continue;
    for (let child = el.firstElementChild; child; child = child.nextElementSibling) {
      if (!(child instanceof HTMLElement)) continue;
      if (SKIP_SCROLL_SCAN_TAGS.has(child.tagName)) continue;
      stack.push({ el: child, depth: depth + 1 });
    }
  }
  savedScrollPositions = snapshots;
}

function restoreDescendantScrolls() {
  if (!savedScrollPositions.length) return;
  const apply = () => {
    for (const { el, top, left } of savedScrollPositions) {
      if (el.isConnected) {
        el.scrollTop = top;
        el.scrollLeft = left;
      }
    }
  };
  apply();
  if (restoreScrollFrame !== undefined) cancelAnimationFrame(restoreScrollFrame);
  restoreScrollFrame = requestAnimationFrame(() => {
    restoreScrollFrame = undefined;
    apply();
  });
}

let deactivatedLocateNonce: number | undefined;
let deactivatedViewState: ReaderViewState | undefined;

onDeactivated(() => {
  captureDescendantScrolls();
  deactivatedLocateNonce = props.locateNonce;
  deactivatedViewState = props.viewState;
  detachParentBridge();
  surfaceActivated.value = false;
  if (restoreScrollFrame !== undefined) {
    cancelAnimationFrame(restoreScrollFrame);
    restoreScrollFrame = undefined;
  }
  surfaceRoot.value?.querySelectorAll<HTMLMediaElement>("video, audio").forEach((media) => {
    if (!media.paused) media.pause();
  });
});

onActivated(() => {
  attachParentBridge();
  surfaceActivated.value = true;
  if (props.locateNonce === deactivatedLocateNonce && isEqual(props.viewState, deactivatedViewState)) {
    restoreDescendantScrolls();
  }
});

onBeforeUnmount(() => {
  detachParentBridge();
  if (restoreScrollFrame !== undefined) {
    cancelAnimationFrame(restoreScrollFrame);
    restoreScrollFrame = undefined;
  }
  savedScrollPositions = [];
});

const parentVisible = inject(overlayScopeVisibleKey, undefined);
provide(
  overlayScopeVisibleKey,
  computed(() => (parentVisible?.value ?? true) && props.visible && surfaceActivated.value),
);

const surfaceComponent = computed(() => READING_SURFACE_COMPONENTS[surfaceKey.value]);
const supportsCitations = computed(() => CONTENT_KIND_DESCRIPTORS[surfaceKey.value].supportsCitations);

const buildLocatorViewProps = () => ({
  node: props.node,
  locator: props.locator,
  locateNonce: props.locateNonce,
  quote: props.quote,
  viewState: props.viewState,
});

const surfacePropBuilders: Record<ReadingSurfaceKey, () => Record<string, unknown>> = {
  pdf: () => ({
    node: props.node,
    path: pdfPath.value,
    page: pdfTargetPage.value,
    locateNonce: props.locateNonce,
    passage: props.quote,
    viewState: props.viewState,
    recognizedPages: props.recognizedPdfPages,
    active: props.active && surfaceActivated.value,
    onPageChange: (page: number) => emit("pdfPageChange", page),
  }),
  word: () => ({ node: props.node, quote: props.quote, locateNonce: props.locateNonce }),
  slides: () => ({
    node: props.node,
    chunks: props.chunks,
    loading: props.loading,
    recognizedText: props.recognizedText,
    locator: props.locator,
    locateNonce: props.locateNonce,
    quote: props.quote,
    viewState: props.viewState,
  }),
  markdown: buildLocatorViewProps,
  website: buildLocatorViewProps,
  media: () => ({
    node: props.node,
    locator: props.locator,
    locateNonce: props.locateNonce,
    quote: props.quote,
    viewState: props.viewState,
    autoplay: props.autoplay,
    visible: props.visible && surfaceActivated.value,
  }),
  image: () => ({
    node: props.node,
    chunks: props.chunks,
    recognizedText: props.recognizedText,
    quote: props.quote,
  }),
  code: () => ({
    node: props.node,
    chunks: props.chunks,
    locator: props.locator,
    locateNonce: props.locateNonce,
  }),
  object: () => ({
    node: props.node,
  }),
  spreadsheet: () => ({
    node: props.node,
    chunks: props.chunks,
    loading: props.loading,
    locator: props.locator,
    locateNonce: props.locateNonce,
    quote: props.quote,
    viewState: props.viewState,
    onSurfaceSelection: (state: SurfaceSelectionState | undefined) => emit("surfaceSelection", state),
  }),
  document: () => ({
    node: props.node,
    chunks: props.chunks,
    loading: props.loading,
    locator: props.locator,
    locateNonce: props.locateNonce,
    quote: props.quote,
  }),
};

const surfaceProps = computed<Record<string, unknown>>(() => surfacePropBuilders[surfaceKey.value]());

function onSurfacePointerOver(event: PointerEvent) {
  if (supportsCitations.value) fileReadingCitations.hover.onBodyPointerOver(event);
}

function onSurfacePointerOut(event: PointerEvent) {
  if (supportsCitations.value) fileReadingCitations.hover.onBodyPointerOut(event);
}

function onSurfaceClickCapture(event: MouseEvent) {
  if (supportsCitations.value) fileReadingCitations.onCitationLinkClick(event);
}
</script>

<template>
  <div ref="surfaceRoot" class="relative flex h-full min-h-0 flex-1 flex-col overflow-hidden">
    <component
      :is="surfaceComponent"
      :key="surfaceKey === 'media' ? node.id : surfaceKey"
      v-bind="surfaceProps"
      @pointerover="onSurfacePointerOver"
      @pointerout="onSurfacePointerOut"
      @click.capture="onSurfaceClickCapture"
    />
    <SpaceCitationPreview
      :state="fileReadingCitations.hover.active.value"
      @open="fileReadingCitations.openCitation"
      @preview-enter="fileReadingCitations.hover.onPreviewPointerEnter"
      @preview-leave="fileReadingCitations.hover.onPreviewPointerLeave"
    />
  </div>
</template>
