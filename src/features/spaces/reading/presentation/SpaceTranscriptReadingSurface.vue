<script setup lang="ts">
import { useTimeoutFn } from "@vueuse/core";
import { ToolbarRoot } from "reka-ui";
import { computed, inject, onBeforeUnmount, onMounted, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { SpaceMediaPlaybackState } from "../../../../foundation/media/playback";
import { toast } from "../../../../shared/ui/toast";
import UiOutlineRail from "../../../../shared/ui/UiOutlineRail.vue";
import UiScrollEdgeFade from "../../../../shared/ui/UiScrollEdgeFade.vue";
import { SPACE_CAPABILITY_COMPONENTS_KEY } from "../../canvas/host/presentation/space-capability-components";
import type { KnowledgeLocator } from "../../model/knowledge/schema/chunk";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import type { SpaceAudioPayload, SpaceVideoPayload } from "../../model/nodes/node-payload";
import type { ReaderViewState } from "../../model/reading/reader-navigation-snapshot";
import { getCanvasEditorSession } from "../../session/canvas/editor-session";
import { useSpaceStore } from "../../session/space-store";
import { captureVideoFrameToCanvas, type VideoFrameCaptureState } from "../video-frame-capture";
import { READER_VIEW_STATE_BRIDGE_KEY } from "./reader-view-state-bridge";
import SpaceTranscriptCue from "./SpaceTranscriptCue.vue";
import SpaceTranscriptPlayer from "./SpaceTranscriptPlayer.vue";
import SpaceTranscriptToolbar from "./SpaceTranscriptToolbar.vue";
import { useTranscriptExport } from "./use-transcript-export";
import { useTranscriptReading } from "./use-transcript-reading";

const capabilities = inject(SPACE_CAPABILITY_COMPONENTS_KEY, {});

const props = withDefaults(
  defineProps<{
    node: SpaceCanvasNode<SpaceVideoPayload | SpaceAudioPayload>;
    locator?: KnowledgeLocator | undefined;
    locateNonce?: number | undefined;
    quote?: string | undefined;
    viewState?: ReaderViewState | undefined;
    autoplay?: boolean;
    visible?: boolean;
  }>(),
  { autoplay: true, visible: true },
);

const { t } = useI18n();
const store = useSpaceStore();
const viewStateBridge = inject(READER_VIEW_STATE_BRIDGE_KEY, undefined);
const scroller = useTemplateRef<HTMLDivElement>("scroller");
const player = useTemplateRef<InstanceType<typeof SpaceTranscriptPlayer>>("player");
const toolbar = useTemplateRef<InstanceType<typeof SpaceTranscriptToolbar>>("toolbar");
const isVideo = computed(() => props.node.data.kind === "video");

const reading = useTranscriptReading({
  getNode: () => props.node,
  getLocator: () => props.locator,
  getQuote: () => props.quote,
  getViewState: () => (props.viewState?.kind === "media" ? props.viewState : undefined),
  shouldAutoplay: () => props.autoplay,
  scroller,
  seekPlayer: (startMs, seekOptions) => void player.value?.seekTo(startMs, seekOptions),
});

const unregisterCapture = viewStateBridge?.registerCapture(() => ({
  kind: "media",
  currentMs: Math.max(0, Math.round(reading.currentMs.value)),
  autoFollow: reading.autoFollow.value,
}));
onBeforeUnmount(() => unregisterCapture?.());

const { copyTranscript, exportItems } = useTranscriptExport(
  () => props.node.data.title,
  reading.segments,
  reading.speakers,
);

const KEY_SKIP_MS: Record<string, number> = {
  ArrowLeft: -5_000,
  ArrowRight: 5_000,
  j: -10_000,
  l: 10_000,
};
const frameCaptureState = shallowRef<VideoFrameCaptureState>("idle");
const { start: scheduleCaptureReset, stop: cancelCaptureReset } = useTimeoutFn(
  () => {
    frameCaptureState.value = "idle";
  },
  1_400,
  { immediate: false },
);

async function handleCaptureFrame(timestampMs: number) {
  if (frameCaptureState.value === "capturing" || props.node.data.kind !== "video") return;
  const sourceNode = props.node as SpaceCanvasNode<SpaceVideoPayload>;
  cancelCaptureReset();
  frameCaptureState.value = "capturing";
  try {
    const created = await captureVideoFrameToCanvas(sourceNode, timestampMs);
    if (!created) {
      if (props.node.id === sourceNode.id) frameCaptureState.value = "idle";
      return;
    }
    if (props.node.id === sourceNode.id) {
      frameCaptureState.value = "captured";
      scheduleCaptureReset();
    }
    toast.success(t("spaces.conversation.capture.saved"), {
      action: {
        label: t("spaces.conversation.capture.show"),
        onClick: () => {
          store.requestReveal([created.id], "focus");
          getCanvasEditorSession().selectNodes([created.id]);
        },
      },
    });
  } catch (error) {
    if (props.node.id === sourceNode.id) frameCaptureState.value = "idle";
    toast.error(getErrorMessage(error));
  }
}

function isFindShortcut(event: KeyboardEvent) {
  return (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "f";
}
function handlePlayback(state: SpaceMediaPlaybackState) {
  store.updateMediaPlayback(props.node.id, state);
}
function isPlaybackShortcutBlocked(event: KeyboardEvent) {
  if (event.metaKey || event.ctrlKey || event.altKey) return true;
  return Boolean((event.target as HTMLElement | null)?.closest("input, textarea, button, video, audio"));
}
function onKeyDown(event: KeyboardEvent) {
  if (isFindShortcut(event)) {
    event.preventDefault();
    toolbar.value?.focusSearch();
    return;
  }
  if (isPlaybackShortcutBlocked(event)) return;
  const normalized = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  const skipDelta = KEY_SKIP_MS[normalized];
  if (skipDelta) {
    event.preventDefault();
    player.value?.skipBy(skipDelta);
  } else if (normalized === " " || normalized === "k") {
    event.preventDefault();
    void player.value?.togglePlayback();
  }
}

onMounted(() => {
  reading.refreshLayout();
  reading.locateCurrent();
});
onBeforeUnmount(() => store.clearMediaPlayback(props.node.id));
watch(
  () => props.node.id,
  () => {
    cancelCaptureReset();
    frameCaptureState.value = "idle";
    reading.resetReadingState();
  },
);
watch(reading.debouncedQuery, reading.resetScroll);
watch(
  () => props.visible,
  (shown) => {
    if (shown) reading.refreshLayout();
  },
  { flush: "post" },
);
watch(() => [props.locator, props.viewState, props.locateNonce] as const, reading.locateCurrent, {
  flush: "post",
});
watch(
  () => [props.quote, reading.segments.value.length] as const,
  () => (props.locator || props.quote) && reading.scrollToHighlighted(),
  { flush: "post" },
);
</script>

<template>
  <div class="@container h-full min-h-0 outline-none" tabindex="-1" @keydown="onKeyDown">
    <div
      data-transcript-layout
      class="flex h-full min-h-0 flex-col bg-surface-raised"
      :class="isVideo && '@4xl:flex-row'"
    >
      <SpaceTranscriptPlayer
        ref="player"
        :media="node.data"
        :visible="visible"
        :frame-capture-state="frameCaptureState"
        @time-update="reading.updateActiveSegment"
        @playback="handlePlayback"
        @capture-frame="void handleCaptureFrame($event)"
      />
      <div
        class="flex min-h-0 flex-1 flex-col overflow-hidden bg-surface-raised"
        :class="isVideo && '@4xl:w-[400px] @4xl:flex-none @6xl:w-[440px]'"
      >
        <SpaceTranscriptToolbar
          v-if="reading.segments.value.length"
          ref="toolbar"
          v-model="reading.query.value"
          :is-video="isVideo"
          :auto-follow="reading.autoFollow.value"
          :export-items="exportItems"
          @toggle-follow="reading.autoFollow.value = !reading.autoFollow.value"
          @copy-all="copyTranscript"
        />
        <div
          v-if="reading.segments.value.length"
          class="relative flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <div
            ref="scroller"
            class="transcript-rows min-h-0 flex-1 overflow-x-hidden overflow-y-auto bg-surface-raised py-2 pb-10"
            :class="reading.chapterOutline.value.length ? 'pr-9 pl-3' : 'px-3'"
          >
            <div
              v-if="reading.visibleSegments.value.length"
              class="w-full"
              :class="!isVideo && '@3xl:mx-auto @3xl:max-w-3xl'"
              :style="{
                paddingTop: `${reading.paddingTop.value}px`,
                paddingBottom: `${reading.paddingBottom.value}px`,
              }"
            >
              <div
                v-for="row in reading.rows.value"
                :key="String(row.key)"
                :ref="reading.measureElement"
                :data-index="row.index"
                class="w-full pb-0.5"
              >
                <SpaceTranscriptCue
                  v-if="reading.visibleSegments.value[row.index]"
                  :segment="reading.visibleSegments.value[row.index]!"
                  :speaker="
                    reading.visibleSegments.value[row.index]!.speakerId
                      ? reading.speakers.value.get(reading.visibleSegments.value[row.index]!.speakerId!)
                      : undefined
                  "
                  :active="reading.activeSegmentId.value === reading.visibleSegments.value[row.index]!.id"
                  :current-ms="
                    reading.activeSegmentId.value === reading.visibleSegments.value[row.index]!.id
                      ? reading.currentMs.value
                      : undefined
                  "
                  :highlighted="
                    reading.highlightedSegmentIds.value.has(reading.visibleSegments.value[row.index]!.id)
                  "
                  :quote="quote"
                  @seek="reading.seekTo"
                />
              </div>
            </div>
            <p
              v-else
              data-reader-ignore-selection
              class="p-4 text-center text-caption text-fg-tertiary select-none"
            >
              {{ t("spaces.transcript.text.noMatches") }}
            </p>
          </div>
          <UiScrollEdgeFade surface="raised" top-class="h-4" bottom-class="h-9" />
          <UiOutlineRail
            v-if="reading.chapterOutline.value.length"
            :items="reading.chapterOutline.value"
            :active-id="reading.activeChapterId.value"
            :label="t('spaces.transcript.chapters.title')"
            @select="reading.jumpToChapter"
          />
        </div>
        <div
          v-else
          data-reader-ignore-selection
          class="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center select-none"
        >
          <p class="max-w-xs text-caption leading-relaxed text-fg-tertiary">
            {{ t("spaces.media.analysis.knowledge.pending") }}
          </p>
          <ToolbarRoot class="inline-flex rounded-md border border-stroke-divider bg-surface-raised p-0.5">
            <component
              :is="capabilities.NodeTranscriptionAction"
              v-if="capabilities.NodeTranscriptionAction"
              :node="node"
            />
          </ToolbarRoot>
        </div>
      </div>
    </div>
  </div>
</template>

<style src="./reader-citation-highlight.css"></style>
