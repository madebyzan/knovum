import { shallowRef } from "vue";

import {
  claimActiveMediaPlayback,
  releaseActiveMediaPlayback,
} from "../../../../foundation/media/active-media-playback";
import type { VideoMaterialNode } from "../material";
import { createAudioChunks } from "../media/audio-chunks";
import { createImageLibrary } from "../media/preview-images";
import { createVideoLibrary } from "../media/preview-video";
import { createSourceMediaLibrary } from "../media/source-media";
import type { VideoAsset, VideoEditProject } from "../project";
import { createStageScene, type StageScene } from "../stage/konva-scene";
import { lastFrameMs, projectDurationMs } from "../timing";
import { audioContext, suspendAudioContext } from "./audio-context";
import { createFrameSources } from "./frame-sources";
import { createPlaybackClock } from "./playback-clock";
import { buildScene } from "./scene-plan";
import { createSoundTrack } from "./sound-track";

interface PlayerOptions {
  spaceId: string;
  project: () => VideoEditProject | undefined;
  materials: () => ReadonlyMap<string, VideoMaterialNode>;
  onFailed: (error: unknown) => void;
}

/** Cadence of the timecode shown as text; the picture itself follows the animation frame. */
const DISPLAY_INTERVAL_MS = 66;

type FrameListener = (timeMs: number, playing: boolean) => void;

/**
 * Composition root of the preview. The audio timeline is the clock, and every animation frame
 * presents the newest decoded picture for the clock's position. When paused, rendering is
 * strictly demand-driven so the main thread stays completely idle between edits/seeks.
 */
export function createPreviewPlayer(options: PlayerOptions) {
  const controller = new AbortController();
  const media = createSourceMediaLibrary(options.materials);
  const videos = createVideoLibrary({ spaceId: options.spaceId, signal: controller.signal, sources: media });
  const images = createImageLibrary(options.materials);
  const chunks = createAudioChunks({
    spaceId: options.spaceId,
    context: audioContext,
    audible: media.audible,
    onFailed: options.onFailed,
  });
  let scene: StageScene | undefined;
  let handle: number | undefined;
  let running = false;
  let dirty = true,
    publishedAt = 0,
    viewScale = 1;
  const durationMs = () => (options.project() ? projectDurationMs(options.project()!) : 0);

  function scheduleTick() {
    if (!running || handle !== undefined) return;
    handle = requestAnimationFrame(tick);
  }

  const invalidate = () => {
    dirty = true;
    scheduleTick();
  };
  const sources = createFrameSources({ videos, images, onChanged: invalidate, onFailed: options.onFailed });
  const clock = createPlaybackClock({ context: audioContext, durationMs });
  const sound = createSoundTrack({ project: options.project, chunks, clock });
  const displayMs = shallowRef(0);
  const listeners = new Set<FrameListener>();

  function publish(force: boolean) {
    const at = clock.positionMs();
    for (const listener of listeners) listener(at, clock.playing.value);
    const now = performance.now();
    if (!force && now - publishedAt < DISPLAY_INTERVAL_MS) return;
    publishedAt = now;
    displayMs.value = at;
  }

  function halt() {
    releaseActiveMediaPlayback(pause);
    clock.pause();
    sound.stop();
    sources.pauseAll();
    suspendAudioContext();
    invalidate();
  }

  function render(project: VideoEditProject, playing: boolean) {
    if (!scene) return;
    scene.resize(project.output, viewScale);
    const at = Math.min(clock.positionMs(), lastFrameMs(project));
    const activeKeys = new Set<string>();
    const nextScene = buildScene(project, at, (asset, sourceMs, slotKey) => {
      if (asset.kind === "video") activeKeys.add(sources.feedKey(asset, slotKey));
      return sources.resolve(asset, sourceMs, playing, slotKey);
    });
    sources.syncActive(activeKeys);
    if (playing) sources.prewarmUpcoming(project, at, activeKeys);
    scene.present(nextScene);
  }

  function seek(value: number) {
    clock.seek(value);
    sound.reposition();
    invalidate();
    publish(true);
  }

  async function play() {
    const project = options.project();
    if (clock.playing.value || !project) return;
    if (clock.positionMs() >= lastFrameMs(project)) {
      clock.seek(0);
      sound.reposition();
    }
    claimActiveMediaPlayback(pause);
    await clock.play();
    sound.pump();
    invalidate();
    publish(true);
  }

  const pause = () => {
    halt();
    publish(true);
  };

  function presentFrame(project: VideoEditProject) {
    if (clock.endReached()) {
      halt();
      seek(lastFrameMs(project));
    }
    const playing = clock.playing.value;
    if (playing) sound.pump();
    if (!playing && !dirty) return;
    dirty = false;
    render(project, playing);
    publish(!playing);
  }

  function tick() {
    handle = undefined;
    if (!running) return;
    const project = options.project();
    if (project && scene) presentFrame(project);
    if (clock.playing.value || dirty) scheduleTick();
  }

  function stop() {
    running = false;
    if (handle !== undefined) cancelAnimationFrame(handle);
    handle = undefined;
    halt();
  }

  return {
    playing: clock.playing,
    displayMs,
    media,
    videos,
    positionMs: () => clock.positionMs(),
    subscribe(listener: FrameListener) {
      listeners.add(listener);
      listener(clock.positionMs(), clock.playing.value);
      return () => listeners.delete(listener);
    },
    seek,
    play,
    pause,
    toggle: () => (clock.playing.value ? (pause(), Promise.resolve()) : play()),
    attach(container: HTMLDivElement) {
      scene?.dispose();
      scene = createStageScene(container);
      invalidate();
      return scene;
    },
    resize(scale: number) {
      viewScale = scale;
      invalidate();
    },
    invalidate,
    revise() {
      sound.revise();
      invalidate();
    },
    forget(asset: VideoAsset) {
      sources.forget(asset);
      chunks.forget(asset);
      media.forget(asset);
      invalidate();
    },
    retry() {
      sources.retry();
      chunks.retry();
      sound.reposition();
      invalidate();
    },
    start() {
      running = true;
      sound.pump();
      if (clock.playing.value || dirty) scheduleTick();
    },
    stop,
    dispose() {
      stop();
      listeners.clear();
      controller.abort();
      sources.dispose();
      images.dispose();
      chunks.dispose();
      videos.dispose();
      media.dispose();
      scene?.dispose();
      scene = undefined;
    },
  };
}
