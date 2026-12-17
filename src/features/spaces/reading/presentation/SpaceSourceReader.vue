<script setup lang="ts">
import { FilePlus2, StickyNote } from "@lucide/vue";
import { useElementSize } from "@vueuse/core";
import { SplitterGroup, SplitterPanel } from "reka-ui";
import { computed, shallowRef, useTemplateRef } from "vue";

import UiDragGhost from "../../../../shared/ui/UiDragGhost.vue";
import UiSplitterHandle from "../../../../shared/ui/UiSplitterHandle.vue";
import type { ReaderLocationSnapshot, ReaderViewState } from "../../model/reading/reader-navigation-snapshot";
import {
  REFERENCE_READER_WIDTH_MAX_PERCENT,
  REFERENCE_READER_WIDTH_MIN_PERCENT,
  REFERENCE_SPLIT_MIN_WIDTH_PX,
  type SourceReaderHost,
  type SourceReaderRequest,
  type SourceReadingTarget,
} from "../../session/source-reader-target";
import { WORKSPACE_MEMORY_POLICY } from "../../session/workspace-memory-policy";
import { useReadingChunks } from "../use-reading-chunks";
import SpaceReaderInspectorSheet from "./SpaceReaderInspectorSheet.vue";
import SpaceReaderSelectionBar from "./SpaceReaderSelectionBar.vue";
import SpaceReferenceBreadcrumb from "./SpaceReferenceBreadcrumb.vue";
import SpaceReferenceReader from "./SpaceReferenceReader.vue";
import SpaceSourceReaderHeader from "./SpaceSourceReaderHeader.vue";
import SpaceSourceReaderSurface from "./SpaceSourceReaderSurface.vue";
import { useReaderPrimaryInteractions } from "./use-reader-primary-interactions";
import { useReaderSurfaceSuspension } from "./use-reader-surface-suspension";
import { useSourceReaderState } from "./use-source-reader-state";

const props = withDefaults(
  defineProps<{
    host?: SourceReaderHost;
    active?: boolean;
    target?: SourceReadingTarget | undefined;
    history?: readonly ReaderLocationSnapshot[] | undefined;
    historyIndex?: number | undefined;
    canSplitReference?: boolean | undefined;
  }>(),
  { host: "canvas", active: true },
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
const { width: bodyWidthPx } = useElementSize(primaryBody);
const headerMenuOpen = shallowRef(false);

const reader = useSourceReaderState({
  host: props.host,
  body: primaryBody,
  scopedTarget: () => props.target,
  scopedHistory: () =>
    props.history && props.historyIndex !== undefined
      ? { canBack: props.historyIndex > 0, canForward: props.historyIndex < props.history.length - 1 }
      : undefined,
  onClose: () => emit("close"),
  onNavigate: (nodeId) => emit("navigate", nodeId),
  onOpenReference: (request) => emit("openReference", request),
  onStepHistory: (delta) => emit("stepHistory", delta),
  onJumpHistory: (index) => emit("jumpHistory", index),
  onCaptureViewState: (viewState) => emit("captureViewState", viewState),
});

const { surfaceMounted } = useReaderSurfaceSuspension({
  active: () => isCanvasHost || props.active,
  onBeforeSuspend: () => {
    if (!isCanvasHost) reader.captureViewState();
  },
});

const isSplitWide = computed(
  () => props.canSplitReference ?? readerWidthPx.value >= REFERENCE_SPLIT_MIN_WIDTH_PX,
);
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
</script>

<template>
  <aside
    v-if="isCanvasHost || reader.sourceNode.value"
    v-show="Boolean(reader.sourceNode.value)"
    ref="readerRoot"
    data-source-reader
    data-bare-key-scope
    :data-reader-host="host"
    :data-reader-kind="reader.readerKind.value ?? 'info'"
    :data-reader-pane="reader.activePane.value"
    :data-reader-focus="isCanvasHost && reader.store.readerFocusMode ? '' : undefined"
    class="relative flex h-full min-h-0 min-w-0 flex-col bg-surface-panel"
    :class="isCanvasHost && !reader.store.readerFocusMode && 'border-r border-(--knovum-window-border-color)'"
    @keydown.escape="reader.closeInspectorSheet"
  >
    <SplitterGroup direction="horizontal" class="relative flex min-h-0 flex-1 outline-none">
      <SplitterPanel
        id="primary-reader"
        :order="1"
        :min-size="36"
        class="flex min-h-0 min-w-0 flex-1 flex-col"
      >
        <SpaceSourceReaderHeader
          v-if="reader.sourceNode.value"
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
          @step-history="reader.stepHistory"
          @toggle-follow="reader.store.readingFollowsSelection = !reader.store.readingFollowsSelection"
          @toggle-focus-mode="reader.store.toggleReaderFocusMode()"
          @close="reader.close()"
        />
        <SpaceReferenceBreadcrumb
          v-if="!isCanvasHost && history && history.length > 1 && historyIndex !== undefined"
          :entries="history"
          :active-index="historyIndex"
          @jump="reader.jumpDocumentHistory"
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
            v-if="
              isCanvasHost &&
              reader.activePane.value === 'read' &&
              interactions.activeAnchor.value &&
              !interactions.drag.drag.value
            "
            :anchor="interactions.activeAnchor.value"
            :container-width="bodyWidthPx"
            :can-save="interactions.capture.canSave.value"
            :can-annotate="interactions.canAnnotate.value"
            :selected-append-target="interactions.capture.selectedAppendTarget.value"
            :existing-note-targets="interactions.capture.existingNoteTargets.value"
            @create-note="interactions.createNotePassage"
            @create-evidence="interactions.createEvidencePassage"
            @highlight="interactions.highlightPassage"
            @comment="interactions.commentPassage"
            @append="interactions.appendPassage"
            @ask="interactions.askAboutPassage"
            @copy="interactions.copyPassage"
          />
          <div class="absolute inset-0 isolate z-0 flex flex-col overflow-hidden">
            <KeepAlive :max="WORKSPACE_MEMORY_POLICY.maxKeptAliveReaderSurfaces">
              <SpaceSourceReaderSurface
                v-if="
                  reader.sourceNode.value &&
                  reader.readerKind.value &&
                  reader.readMounted.value &&
                  surfaceMounted
                "
                :key="`${reader.store.activeSpaceId ?? ''}:${reader.sourceNode.value.id}`"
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
                :active="active"
                :visible="active && !reader.inspectorSheetOpen.value && !headerMenuOpen"
                @pdf-page-change="interactions.currentPdfPage.value = $event"
                @surface-selection="interactions.surfaceSelection.value = $event"
              />
            </KeepAlive>
          </div>
          <SpaceReaderInspectorSheet
            v-if="reader.sourceNode.value"
            :node="reader.sourceNode.value"
            :open="reader.inspectorSheetOpen.value"
            :readable="Boolean(reader.readerKind.value)"
            @close="reader.closeInspectorSheet"
          />
        </div>
      </SplitterPanel>

      <template v-if="reader.sourceNode.value && reader.hasReference.value && isSplitWide">
        <UiSplitterHandle />
        <SplitterPanel
          id="reference-reader"
          :order="2"
          :min-size="REFERENCE_READER_WIDTH_MIN_PERCENT"
          :default-size="reader.store.referenceWidth"
          :max-size="REFERENCE_READER_WIDTH_MAX_PERCENT"
          class="flex min-h-0 min-w-0 flex-col"
          @resize="reader.store.setReferenceWidth"
        >
          <SpaceReferenceReader
            :active="active"
            :primary-title="reader.sourceNode.value.data.title"
            @focus-primary-from-loop="reader.focusPrimaryFromLoop"
            @promote-to-primary="reader.promoteReference"
            @close="reader.closeReferenceAndFocus"
          />
        </SplitterPanel>
      </template>
    </SplitterGroup>

    <div
      v-if="reader.sourceNode.value && reader.hasReference.value && !isSplitWide"
      class="absolute inset-0 z-30 flex min-h-0 flex-col"
    >
      <SpaceReferenceReader
        overlay
        :active="active"
        :primary-title="reader.sourceNode.value.data.title"
        @focus-primary-from-loop="reader.focusPrimaryFromLoop"
        @promote-to-primary="reader.promoteReference"
        @close="reader.closeReferenceAndFocus"
      />
    </div>

    <UiDragGhost
      v-if="interactions.drag.drag.value"
      :x="interactions.drag.drag.value.x"
      :y="interactions.drag.drag.value.y"
      :droppable="interactions.drag.drag.value.target !== undefined"
    >
      <FilePlus2 v-if="interactions.drag.drag.value.target?.kind === 'append'" class="size-3.5 shrink-0" />
      <StickyNote v-else class="size-3.5 shrink-0" />
      <span class="truncate">{{
        interactions.drag.drag.value.target?.kind === "append"
          ? interactions.drag.drag.value.target.title
          : interactions.drag.drag.value.item.text
      }}</span>
    </UiDragGhost>
  </aside>
</template>
