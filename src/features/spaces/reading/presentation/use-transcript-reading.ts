import { refDebounced } from "@vueuse/core";
import { search } from "fast-fuzzy";
import { computed, ref, shallowRef, type MaybeRefOrGetter } from "vue";
import { useI18n } from "vue-i18n";

import { formatDurationMs } from "../../../../foundation/media/format-duration";
import type { UiOutlineItem } from "../../../../shared/ui/UiOutlineRail.vue";
import type { KnowledgeLocator } from "../../model/knowledge/schema/chunk";
import { buildSpeakerMap } from "../../model/media/speaker-display";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import type { SpaceAudioPayload, SpaceVideoPayload } from "../../model/nodes/node-payload";
import type { ReaderViewState } from "../../model/reading/reader-navigation-snapshot";
import { useTranscriptVirtualizer } from "./use-transcript-virtualizer";

export interface TranscriptReadingOptions {
  getNode: () => SpaceCanvasNode<SpaceVideoPayload | SpaceAudioPayload>;
  getLocator: () => KnowledgeLocator | undefined;
  getQuote: () => string | undefined;
  getViewState?: () => Extract<ReaderViewState, { kind: "media" }> | undefined;
  shouldAutoplay?: () => boolean;
  scroller: MaybeRefOrGetter<HTMLDivElement | null>;
  seekPlayer: (startMs: number, options?: { autoplay?: boolean }) => void;
}

/** Projects transcript segments, chapters, search filter, highlights, and scroll sync for media reading. */
export function useTranscriptReading(options: TranscriptReadingOptions) {
  const { t } = useI18n();
  const query = ref("");
  const debouncedQuery = refDebounced(query, 120);
  const autoFollow = shallowRef(true);
  const activeSegmentId = shallowRef<string>();
  const currentMs = shallowRef(0);

  const transcript = computed(() => options.getNode().data.mediaKnowledge?.transcript);
  const segments = computed(() => transcript.value?.segments ?? []);
  const speakers = computed(() =>
    buildSpeakerMap(transcript.value?.speakerTracks, (index) =>
      t("spaces.transcript.speakers.label", { index }),
    ),
  );
  const chapters = computed(() => options.getNode().data.mediaKnowledge?.insights?.chapters ?? []);
  const chapterOutline = computed<readonly UiOutlineItem[]>(() =>
    chapters.value.map((chapter) => ({
      id: String(chapter.startMs),
      label: chapter.title,
      secondaryLabel: formatDurationMs(chapter.startMs),
      level: 1,
    })),
  );
  const activeChapterId = computed(() => {
    const hit = chapters.value.findLast((chapter) => currentMs.value >= chapter.startMs) ?? chapters.value[0];
    return hit ? String(hit.startMs) : undefined;
  });
  const visibleSegments = computed(() => {
    const needle = debouncedQuery.value.trim();
    return needle
      ? search(needle, segments.value, { keySelector: (segment) => segment.text })
      : segments.value;
  });
  const highlightedSegmentIds = computed<ReadonlySet<string>>(() => {
    const loc = options.getLocator()?.location;
    const needle = options.getQuote()?.trim();
    const ids = new Set<string>();
    for (const segment of visibleSegments.value) {
      const matched =
        loc?.kind === "media"
          ? segment.endMs > loc.startMs && segment.startMs < loc.endMs
          : Boolean(needle && segment.text.includes(needle));
      if (matched) ids.add(segment.id);
    }
    return ids;
  });

  const virtualizer = useTranscriptVirtualizer(options.scroller, visibleSegments);

  function updateActiveSegment(ms: number) {
    currentMs.value = ms;
    const hit = segments.value.findLast((segment) => ms >= segment.startMs) ?? segments.value[0];
    if (hit && hit.id !== activeSegmentId.value) {
      activeSegmentId.value = hit.id;
      if (autoFollow.value && !debouncedQuery.value.trim())
        virtualizer.scrollToSegment(hit.startMs, "center");
    }
  }

  function scrollToHighlighted() {
    const matched = visibleSegments.value.find((segment) => highlightedSegmentIds.value.has(segment.id));
    if (matched) virtualizer.scrollToSegment(matched.startMs, "center");
  }

  function seekTo(startMs: number, seekOptions?: { autoplay?: boolean }) {
    updateActiveSegment(startMs);
    options.seekPlayer(startMs, seekOptions);
  }

  function jumpToChapter(id: string) {
    const startMs = Number(id);
    if (!Number.isFinite(startMs)) return;
    seekTo(startMs, { autoplay: true });
    const target = visibleSegments.value.find((segment) => segment.endMs > startMs);
    if (target) virtualizer.scrollToSegment(target.startMs, "start");
  }

  function locateCurrent() {
    const viewState = options.getViewState?.();
    if (viewState) {
      if (viewState.autoFollow !== undefined) autoFollow.value = viewState.autoFollow;
      seekTo(viewState.currentMs, { autoplay: false });
      return;
    }
    const locator = options.getLocator();
    if (locator?.location.kind === "media") {
      seekTo(locator.location.startMs, { autoplay: options.shouldAutoplay?.() ?? false });
    }
    if (locator || options.getQuote()) scrollToHighlighted();
  }

  function resetReadingState() {
    query.value = "";
    activeSegmentId.value = undefined;
    currentMs.value = 0;
    virtualizer.resetScroll();
  }

  return {
    query,
    debouncedQuery,
    autoFollow,
    activeSegmentId,
    currentMs,
    segments,
    speakers,
    chapterOutline,
    activeChapterId,
    visibleSegments,
    highlightedSegmentIds,
    ...virtualizer,
    updateActiveSegment,
    scrollToHighlighted,
    seekTo,
    jumpToChapter,
    locateCurrent,
    resetReadingState,
  };
}
