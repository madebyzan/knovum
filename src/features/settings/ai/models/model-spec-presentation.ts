import { Film, Image as ImageIcon } from "@lucide/vue";
import type { Component } from "vue";

import { formatBytes } from "../../../../foundation/format/bytes";
import type { ExecutionCapability } from "../../../../shared/contracts/generated/ai/ExecutionCapability";
import type { ModelSpec } from "../../../../shared/contracts/generated/ai/ModelSpec";
import type { ModelSpecProvenance } from "../../../../shared/contracts/generated/ai/ModelSpecProvenance";

const SEPARATOR = " · ";

export type ModelSpecLine = { key: string; label: string; value: string; icon?: Component | undefined };

export type ModelSpecLabels = {
  referencesLabel: string;
  references: (count: number) => string;
  perImageSize: (size: string) => string;
  framesLabel: string;
  durationsLabel: string;
  durationSeconds: (seconds: number) => string;
};

export const PROVENANCE_LABEL_KEYS: Record<ModelSpecProvenance, string> = {
  catalog: "settings.ai.models.spec.provenance.catalog",
  protocol: "settings.ai.models.spec.provenance.protocol",
};

type ReferenceLimits = { maxReferenceImages: number; maxBytesPerImage: number };

function referenceKey(limits: ReferenceLimits | null | undefined) {
  return limits?.maxReferenceImages ? `${limits.maxReferenceImages}:${limits.maxBytesPerImage}` : "";
}

function referenceValue(limits: ReferenceLimits, labels: ModelSpecLabels) {
  const parts = [labels.references(limits.maxReferenceImages)];
  if (limits.maxBytesPerImage > 0) {
    parts.push(labels.perImageSize(formatBytes(limits.maxBytesPerImage)));
  }
  return parts.join(SEPARATOR);
}

function activeLimits(limits: ReferenceLimits | null | undefined) {
  return limits && limits.maxReferenceImages > 0 ? limits : undefined;
}

/** A budget both modalities share is stated once; otherwise each line carries its modality. */
function pushReferenceLines(
  lines: ModelSpecLine[],
  labels: ModelSpecLabels,
  imageLimits: ReferenceLimits | null | undefined,
  videoLimits: ReferenceLimits | null | undefined,
) {
  const image = activeLimits(imageLimits);
  const video = activeLimits(videoLimits);
  if (image && video && referenceKey(image) === referenceKey(video)) {
    lines.push({ key: "references", label: labels.referencesLabel, value: referenceValue(image, labels) });
    return;
  }
  const split = Boolean(image && video);
  if (image) {
    lines.push({
      key: "references-image",
      label: labels.referencesLabel,
      value: referenceValue(image, labels),
      icon: split ? ImageIcon : undefined,
    });
  }
  if (video) {
    lines.push({
      key: "references-video",
      label: labels.referencesLabel,
      value: referenceValue(video, labels),
      icon: split ? Film : undefined,
    });
  }
}

/** Aspect ratios are compared as a set, so an identical list is stated once. */
function pushFrameLines(
  lines: ModelSpecLine[],
  label: string,
  imageFrames: readonly string[],
  videoFrames: readonly string[],
) {
  const shared = imageFrames.length > 0 && imageFrames.join() === videoFrames.join();
  if (shared) {
    lines.push({ key: "frames", label, value: imageFrames.join(SEPARATOR) });
    return;
  }
  if (imageFrames.length) {
    lines.push({
      key: "frames-image",
      label,
      value: imageFrames.join(SEPARATOR),
      icon: videoFrames.length ? ImageIcon : undefined,
    });
  }
  if (videoFrames.length) {
    lines.push({
      key: "frames-video",
      label,
      value: videoFrames.join(SEPARATOR),
      icon: imageFrames.length ? Film : undefined,
    });
  }
}

/** Builds compact display lines for the modalities this model is enabled to execute. */
export function buildModelSpecLines(
  spec: ModelSpec,
  capabilities: readonly ExecutionCapability[],
  labels: ModelSpecLabels,
): ModelSpecLine[] {
  const image = capabilities.includes("image-generation") ? spec.image : null;
  const video = capabilities.includes("video-generation") ? spec.video : null;
  const lines: ModelSpecLine[] = [];
  pushReferenceLines(lines, labels, image, video);
  pushFrameLines(lines, labels.framesLabel, image?.aspectRatios ?? [], video?.aspectRatios ?? []);
  if (video) {
    lines.push({
      key: "durations",
      label: labels.durationsLabel,
      value: video.durationsSeconds.map(labels.durationSeconds).join(SEPARATOR),
    });
  }
  return lines;
}
