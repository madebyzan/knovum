import { clamp } from "es-toolkit";

import type { VideoEditProject, VideoTextOverlay, VideoTextStyle } from "../project";
import { createTextOverlay, MIN_CLIP_MS } from "../project";
import { projectDurationMs } from "../timing";
import { commitProject } from "./commit";

const DEFAULT_TEXT_MS = 3_000;

export function addTextOverlay(
  project: VideoEditProject,
  atMs: number,
  style: VideoTextStyle,
  text: string,
): VideoEditProject {
  const durationMs = projectDurationMs(project);
  const startMs = clamp(Math.round(atMs), 0, Math.max(0, durationMs - MIN_CLIP_MS));
  const endMs = clamp(startMs + DEFAULT_TEXT_MS, startMs + MIN_CLIP_MS, durationMs);
  return commitProject({
    ...project,
    textTrack: { overlays: [...project.textTrack.overlays, createTextOverlay(startMs, endMs, style, text)] },
  });
}

export function updateTextOverlay(
  project: VideoEditProject,
  overlayId: string,
  patch: Partial<VideoTextOverlay>,
): VideoEditProject {
  const item = project.textTrack.overlays.find((candidate) => candidate.id === overlayId);
  if (!item) return project;
  const durationMs = projectDurationMs(project);
  const merged = { ...item, ...patch };
  const next = {
    ...merged,
    startMs: clamp(merged.startMs, 0, Math.max(0, durationMs - MIN_CLIP_MS)),
    endMs: clamp(merged.endMs, merged.startMs + MIN_CLIP_MS, durationMs),
  };
  if (!next.text.trim()) return project;
  return commitProject({
    ...project,
    textTrack: {
      overlays: project.textTrack.overlays.map((candidate) =>
        candidate.id === overlayId ? next : candidate,
      ),
    },
  });
}

export function updateTextStyle(
  project: VideoEditProject,
  overlayId: string,
  patch: Partial<VideoTextStyle>,
): VideoEditProject {
  const item = project.textTrack.overlays.find((candidate) => candidate.id === overlayId);
  return item ? updateTextOverlay(project, overlayId, { style: { ...item.style, ...patch } }) : project;
}

/** Moves a text block in time while keeping its length. */
export function moveTextOverlay(
  project: VideoEditProject,
  overlayId: string,
  startMs: number,
): VideoEditProject {
  const item = project.textTrack.overlays.find((candidate) => candidate.id === overlayId);
  if (!item) return project;
  const length = item.endMs - item.startMs;
  const start = clamp(Math.round(startMs), 0, Math.max(0, projectDurationMs(project) - length));
  return updateTextOverlay(project, overlayId, { startMs: start, endMs: start + length });
}

export function duplicateTextOverlay(project: VideoEditProject, overlayId: string): VideoEditProject {
  const item = project.textTrack.overlays.find((candidate) => candidate.id === overlayId);
  if (!item) return project;
  const durationMs = projectDurationMs(project);
  const length = item.endMs - item.startMs;
  const startMs = clamp(item.endMs, 0, Math.max(0, durationMs - MIN_CLIP_MS));
  const endMs = clamp(startMs + length, startMs + MIN_CLIP_MS, durationMs);
  const copy: VideoTextOverlay = {
    ...item,
    id: crypto.randomUUID(),
    startMs,
    endMs,
    style: { ...item.style },
  };
  return commitProject({ ...project, textTrack: { overlays: [...project.textTrack.overlays, copy] } });
}

export function removeTextOverlay(project: VideoEditProject, overlayId: string): VideoEditProject {
  return commitProject({
    ...project,
    textTrack: { overlays: project.textTrack.overlays.filter((item) => item.id !== overlayId) },
  });
}
