import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { TrimEdge } from "../edits/trim";
import type { VideoAudioClip, VideoClip, VideoEditProject } from "../project";
import { timeToPx, timeToTimelineX } from "../timeline/scale";
import { clipLengthMs } from "../timing";
import type { VideoEditor } from "./use-video-editor";

/** The lane identity of one clip block: its gesture kinds, its frame-stepped trim, its floor width. */
export interface ClipDragLane<C> {
  moveKind: "clip-move" | "audio-move";
  trimKind: "clip-trim" | "audio-trim";
  stepTrim: (
    project: VideoEditProject,
    clip: C,
    edge: TrimEdge,
    direction: -1 | 1,
  ) => VideoEditProject | undefined;
  minWidthPx: number;
}

/**
 * Selection, geometry and the drag/trim gestures of a timeline clip block. Each lane keeps its own
 * `trimKind` undo merge prefix, so trimming one lane never coalesces with a trim of another.
 */
export function useClipDrag<C extends VideoClip | VideoAudioClip>(
  clip: () => C,
  editor: VideoEditor,
  lane: ClipDragLane<C>,
) {
  const { t } = useI18n();
  const { timeline, gestures, selection, materials, visibleProject, commit } = editor;

  const selected = computed(() => selection.selection.value?.id === clip().id);
  const geometry = computed(() => ({
    left: `${timeToTimelineX(clip().timelineStartMs, timeline.pxPerSecond.value)}px`,
    width: `${Math.max(lane.minWidthPx, timeToPx(clipLengthMs(clip()), timeline.pxPerSecond.value))}px`,
  }));
  const title = computed(
    () =>
      materials.available.value.get(clip().assetId)?.data.title ??
      t("spaces.media.videoEditor.materials.unavailable"),
  );

  function beginMove(event: PointerEvent) {
    gestures.begin(event, {
      kind: lane.moveKind,
      id: clip().id,
      grabMs: timeline.timeAt(event) - clip().timelineStartMs,
    });
  }

  function beginTrim(event: PointerEvent, edge: TrimEdge) {
    gestures.begin(event, { kind: lane.trimKind, id: clip().id, edge });
  }

  /** Keyboard trimming steps one edge by a frame, merged into the same undo entry per clip edge. */
  function nudge(edge: TrimEdge, direction: -1 | 1) {
    const project = visibleProject.value;
    if (!project) return;
    const next = lane.stepTrim(project, clip(), edge, direction);
    if (next) commit(next, `${lane.trimKind}:${clip().id}`);
  }

  return { selected, geometry, title, beginMove, beginTrim, nudge };
}
