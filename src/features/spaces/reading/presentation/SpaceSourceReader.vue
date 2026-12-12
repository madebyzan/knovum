<script setup lang="ts">
import { FilePlus2, StickyNote } from "@lucide/vue";
import { useElementSize } from "@vueuse/core";
import { SplitterGroup, SplitterPanel } from "reka-ui";
import { computed, provide, shallowRef, useTemplateRef } from "vue";

import UiDragGhost from "../../../../shared/ui/UiDragGhost.vue";
import UiSplitterHandle from "../../../../shared/ui/UiSplitterHandle.vue";
import { groundedCitationNavigationTarget } from "../../model/knowledge/grounded-citation";
import type { GroundedCitation } from "../../model/knowledge/schema/grounded-citation";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { formatReaderSnapshotLocation, type ReaderLocationSnapshot, type ReaderViewState } from "../../model/reading/reader-navigation-snapshot";
import { openSpaceNode } from "../../session/canvas/selection-actions";
import { buildSourceReaderLocator, classifyReadableSource, defaultSourceLocation, REFERENCE_PANEL_WIDTH_MAX, REFERENCE_PANEL_WIDTH_MIN, type SourceReaderHost, type SourceReaderRequest, type SourceReadingTarget } from "../../session/source-reader-target";
import { useReadingChunks } from "../use-reading-chunks";
import { createReaderViewStateBridge, READER_CITATION_OPEN_KEY, READER_VIEW_STATE_BRIDGE_KEY } from "./reader-view-state-bridge";
import { SOURCE_READER_NAVIGATE_KEY } from "./source-reader-navigation";
import SpaceReaderInfoSurface from "./SpaceReaderInfoSurface.vue";
import SpaceReaderSelectionBar from "./SpaceReaderSelectionBar.vue";
import SpaceReferenceBreadcrumb from "./SpaceReferenceBreadcrumb.vue";
import SpaceReferencePanel from "./SpaceReferencePanel.vue";
import SpaceSourceReaderHeader from "./SpaceSourceReaderHeader.vue";
import SpaceSourceReaderSurface from "./SpaceSourceReaderSurface.vue";
import { useReaderPrimaryInteractions } from "./use-reader-primary-interactions";
import { useSourceReaderState } from "./use-source-reader-state";

const REFERENCE_SPLIT_MIN_WIDTH = 760;

const props = withDefaults(
  defineProps<{
    host?: SourceReaderHost;
    target?: SourceReadingTarget | undefined;
    history?: readonly ReaderLocationSnapshot[] | undefined;
    historyIndex?: number | undefined;
  }>(),
  { host: "canvas" },
);
const emit = defineEmits<{
  close: [];
  navigate: [nodeId: string];
  openReference: [request: SourceReaderRequest];
  stepHistory: [delta: -1 | 1];
  jumpHistory: [index: number];
  captureViewState: [viewState: ReaderViewState];
}>();

const isCanvasHost = props.host === "canvas";
const readerRoot = useTemplateRef<HTMLElement>("readerRoot");
const primaryBody = useTemplateRef<HTMLElement>("body");
const { width: readerWidthPx } = useElementSize(readerRoot);
const { width: bodyWidth } = useElementSize(primaryBody);
const headerMenuOpen = shallowRef(false);
const primaryBridge = createReaderViewStateBridge();
provide(READER_VIEW_STATE_BRIDGE_KEY, primaryBridge);

const reader = useSourceReaderState(
  props.host,
  () => props.target,
  () => emit("close"),
  () =>
    props.history && props.historyIndex !== undefined
      ? { canBack: props.historyIndex > 0, canForward: props.historyIndex < props.history.length - 1 }
      : undefined,
);

function capturePrimaryViewState() {
  const captured = primaryBridge.capture();
  if (!captured) return;
  if (isCanvasHost) reader.store.updatePrimaryViewState(captured);
  else emit("captureViewState", captured);
}

provide(READER_CITATION_OPEN_KEY, (citation: GroundedCitation) => {
  const resolved = groundedCitationNavigationTarget(citation);
  if (!resolved) return;
  capturePrimaryViewState();
  const request: SourceReaderRequest = {
    nodeId: resolved.target.nodeId,
    nodeTitle: resolved.target.nodeTitle,
    locator: resolved.target.locator,
    quote: resolved.target.text ?? resolved.target.locator.quote?.exact,
    citationState: resolved.citationState,
    pane: "read",
  };
  if (isCanvasHost) reader.store.openReference(request);
  else emit("openReference", request);
});

provide(SOURCE_READER_NAVIGATE_KEY, (targetNode: SpaceCanvasNode) => {
  capturePrimaryViewState();
  if (!isCanvasHost) {
    emit("navigate", targetNode.id);
    return;
  }
  if (classifyReadableSource(targetNode.data)) {
    reader.store.openReference({
      nodeId: targetNode.id,
      nodeTitle: targetNode.data.title,
      locator: buildSourceReaderLocator(targetNode.data, defaultSourceLocation(targetNode.data)),
      pane: "read",
    });
    return;
  }
  void openSpaceNode(targetNode);
});

const hasReference = computed(() => isCanvasHost && Boolean(reader.store.referenceTarget));
const isSplitWide = computed(() => readerWidthPx.value >= REFERENCE_SPLIT_MIN_WIDTH);
const readingChunks = useReadingChunks(
  () => reader.store.activeSpaceId,
  reader.sourceNode,
  computed(() => (reader.readMounted.value ? reader.readerKind.value : undefined)),
);
const interactions = useReaderPrimaryInteractions({
  isCanvasHost,
  body: primaryBody,
  sourceNode: reader.sourceNode,
  readerKind: reader.readerKind,
  target: reader.target,
  activePane: reader.activePane,
  chunks: readingChunks.chunks,
});
const primaryLocationLabel = computed(() => {
  if (reader.readerKind.value === "pdf") return `p.${interactions.currentPdfPage.value}`;
  return reader.target.value ? formatReaderSnapshotLocation(reader.target.value) : undefined;
});

function handleStepHistory(delta: -1 | 1) {
  capturePrimaryViewState();
  if (isCanvasHost) reader.store.stepReadingHistory(delta);
  else emit("stepHistory", delta);
}
function handleJumpDocumentHistory(index: number) {
  capturePrimaryViewState();
  emit("jumpHistory", index);
}
function handlePromoteReference() {
  capturePrimaryViewState();
  reader.store.promoteReferenceToPrimary();
}
function handleFocusPrimaryFromLoop() {
  capturePrimaryViewState();
  reader.store.focusPrimaryFromLoopCue();
}
function closeReferenceAndFocusPrimary() {
  reader.store.closeReferencePanel();
  primaryBody.value?.focus();
}
</script>

<template>
  <aside
    v-if="reader.sourceNode.value"
    ref="readerRoot"
    data-source-reader
    data-bare-key-scope
    :data-reader-host="host"
    :data-reader-kind="reader.readerKind.value ?? 'info'"
    :data-reader-pane="reader.activePane.value"
    :data-reader-focus="isCanvasHost && reader.store.readerFocusMode ? '' : undefined"
    class="relative flex h-full min-h-0 min-w-0 flex-col bg-surface-panel"
    :class="isCanvasHost && !reader.store.readerFocusMode && 'border-r border-(--knovum-window-border-color)'"
  >
    <SplitterGroup direction="horizontal" class="relative flex min-h-0 flex-1 outline-none">
      <SplitterPanel id="primary-reader" :order="1" :min-size="35" class="flex min-h-0 min-w-0 flex-1 flex-col">
        <SpaceSourceReaderHeader
          v-model:menu-open="headerMenuOpen"
          :node="reader.sourceNode.value"
          :host="host"
          :pane="reader.activePane.value"
          :readable="Boolean(reader.readerKind.value)"
          :can-back="reader.canBack.value"
          :can-forward="reader.canForward.value"
          :follows-selection="reader.store.readingFollowsSelection"
          :focus-mode="isCanvasHost && reader.store.readerFocusMode"
          :locator="reader.target.value?.locator"
          @update:pane="reader.store.setReadingPane"
          @step-history="handleStepHistory"
          @toggle-follow="reader.store.readingFollowsSelection = !reader.store.readingFollowsSelection"
          @toggle-focus-mode="reader.store.toggleReaderFocusMode()"
          @close="reader.close()"
        />
        <SpaceReferenceBreadcrumb
          v-if="!isCanvasHost && history && history.length > 1 && historyIndex !== undefined"
          :entries="history"
          :active-index="historyIndex"
          @jump="handleJumpDocumentHistory"
        />
        <div
          ref="body"
          data-reader-body
          tabindex="-1"
          class="relative min-h-0 flex-1 overflow-hidden outline-none select-text"
          @mousedown="interactions.onMouseDown"
          @contextmenu="interactions.selection.onContextMenu"
        >
          <SpaceReaderSelectionBar
            v-if="isCanvasHost && reader.activePane.value === 'read' && interactions.activeAnchor.value && !interactions.drag.drag.value"
            :anchor="interactions.activeAnchor.value"
            :container-width="bodyWidth"
            :can-save="interactions.capture.canSave.value"
            :can-annotate="interactions.canAnnotate.value"
            :selected-append-target="interactions.capture.selectedAppendTarget.value"
            :existing-note-targets="interactions.capture.existingNoteTargets.value"
            @create-note="interactions.runAction((passage) => interactions.capture.createNote(passage))"
            @create-evidence="interactions.runAction((passage) => interactions.capture.createEvidence(passage))"
            @highlight="(color) => interactions.runAction((passage) => interactions.annotations.createAnnotation({ kind: 'highlight', location: passage.location, quote: passage.text, style: { color } }))"
            @comment="(bodyText, color) => interactions.runAction((passage) => interactions.annotations.createAnnotation({ kind: 'comment', location: passage.location, quote: passage.text, body: bodyText, style: { color } }))"
            @append="(targetId) => interactions.runAction((passage) => interactions.capture.appendToNode(passage, targetId))"
            @ask="interactions.runAction((passage) => interactions.capture.askAboutPassage(passage))"
            @copy="interactions.runAction((passage) => interactions.capture.copyPassage(passage))"
          />
          <div
            v-if="reader.readerKind.value && reader.readMounted.value"
            class="absolute inset-0 isolate z-0 flex flex-col overflow-hidden"
            :class="reader.activePane.value !== 'read' && 'pointer-events-none invisible'"
            :inert="reader.activePane.value !== 'read'"
          >
            <SpaceSourceReaderSurface
              :node="reader.sourceNode.value"
              :kind="reader.readerKind.value"
              :chunks="readingChunks.chunks.value"
              :loading="readingChunks.loading.value"
              :recognized-pdf-pages="readingChunks.recognizedPdfPages.value"
              :recognized-text="readingChunks.recognizedText"
              :locator="reader.target.value?.locator"
              :locate-nonce="reader.target.value?.nonce"
              :quote="reader.targetQuote.value"
              :view-state="reader.target.value?.viewState"
              :autoplay="Boolean(reader.target.value?.autoplay)"
              :visible="reader.activePane.value === 'read' && !headerMenuOpen"
              @pdf-page-change="interactions.currentPdfPage.value = $event"
              @surface-selection="interactions.surfaceSelection.value = $event"
            />
          </div>
          <SpaceReaderInfoSurface v-if="reader.activePane.value === 'info'" class="absolute inset-0 z-10" :node="reader.sourceNode.value" />
        </div>
      </SplitterPanel>

      <template v-if="hasReference && isSplitWide">
        <UiSplitterHandle />
        <SplitterPanel
          id="reference-reader"
          :order="2"
          :min-size="REFERENCE_PANEL_WIDTH_MIN"
          :default-size="reader.store.referenceWidth"
          :max-size="REFERENCE_PANEL_WIDTH_MAX"
          class="flex min-h-0 min-w-0 flex-col"
          @resize="reader.store.setReferenceWidth"
        >
          <SpaceReferencePanel
            :primary-title="reader.sourceNode.value.data.title"
            :primary-location="primaryLocationLabel"
            @focus-primary="primaryBody?.focus()"
            @focus-primary-from-loop="handleFocusPrimaryFromLoop"
            @promote-to-primary="handlePromoteReference"
            @close="closeReferenceAndFocusPrimary"
          />
        </SplitterPanel>
      </template>
    </SplitterGroup>

    <div v-if="hasReference && !isSplitWide" class="absolute inset-0 z-30 flex min-h-0 flex-col">
      <SpaceReferencePanel
        overlay
        :primary-title="reader.sourceNode.value.data.title"
        :primary-location="primaryLocationLabel"
        @focus-primary="closeReferenceAndFocusPrimary"
        @focus-primary-from-loop="handleFocusPrimaryFromLoop"
        @promote-to-primary="handlePromoteReference"
        @close="closeReferenceAndFocusPrimary"
      />
    </div>

    <UiDragGhost v-if="interactions.drag.drag.value" :x="interactions.drag.drag.value.x" :y="interactions.drag.drag.value.y" :droppable="interactions.drag.drag.value.target !== undefined">
      <FilePlus2 v-if="interactions.drag.drag.value.target?.kind === 'append'" class="size-3.5 shrink-0" />
      <StickyNote v-else class="size-3.5 shrink-0" />
      <span class="truncate">{{ interactions.drag.drag.value.target?.kind === "append" ? interactions.drag.drag.value.target.title : interactions.drag.drag.value.item.text }}</span>
    </UiDragGhost>
  </aside>
</template>
