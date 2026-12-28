import { Film, Image as ImageIcon } from "@lucide/vue";
import type { Component } from "vue";

import {
  summarizeTextCreditRate,
  summarizeMediaCreditRange,
} from "../../../../foundation/ai/model-credit-pricing";
import type { ModelKind } from "../../../../shared/contracts/generated/ai/ModelKind";
import type { ModelSpec } from "../../../../shared/contracts/generated/ai/ModelSpec";
import type { ModelSpecProvenance } from "../../../../shared/contracts/generated/ai/ModelSpecProvenance";
import type { VideoAudioMode } from "../../../../shared/contracts/generated/ai/VideoAudioMode";
import { formatBytes } from "../../../../shared/format/bytes";

const SEPARATOR = " · ";

type ModelSpecLine = { key: string; label: string; value: string; icon?: Component | undefined };

export type ModelSpecLabels = {
  referencesLabel: string;
  references: (count: number) => string;
  perImageSize: (size: string) => string;
  framesLabel: string;
  durationsLabel: string;
  durationSeconds: (seconds: number) => string;
  resolutionsLabel?: string;
  qualitiesLabel?: string;
  audioLabel?: string;
  audioMode?: (mode: VideoAudioMode) => string;
  pricingLabel?: string;
  textPricing?: (input: number, output: number) => string;
  perRequestPricing?: (credits: number) => string;
  perSecondPricing?: (credits: number) => string;
  fromCreditsPricing?: (credits: number) => string;
  fromPerSecondPricing?: (credits: number) => string;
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

function formatMediaPricingValue(
  range: NonNullable<ReturnType<typeof summarizeMediaCreditRange>>,
  labels: ModelSpecLabels,
): string | undefined {
  const isPerSecond = range.billingUnit === "per_second";
  const formatter =
    range.minCredits === range.maxCredits
      ? isPerSecond
        ? labels.perSecondPricing
        : labels.perRequestPricing
      : isPerSecond
        ? labels.fromPerSecondPricing
        : labels.fromCreditsPricing;
  return formatter?.(range.minCredits);
}

function pushPricingLine(lines: ModelSpecLine[], spec: ModelSpec, kind: ModelKind, labels: ModelSpecLabels) {
  if (!spec.pricing || !labels.pricingLabel) return;
  if (kind === "text") {
    const rate = summarizeTextCreditRate(spec.pricing);
    if (rate && labels.textPricing) {
      lines.push({
        key: "pricing",
        label: labels.pricingLabel,
        value: labels.textPricing(rate.inputPer1M, rate.outputPer1M),
      });
    }
    return;
  }
  const range = summarizeMediaCreditRange(spec.pricing);
  const value = range ? formatMediaPricingValue(range, labels) : undefined;
  if (value) lines.push({ key: "pricing", label: labels.pricingLabel, value });
}

function pushTierListLine(
  lines: ModelSpecLine[],
  key: string,
  label: string | undefined,
  values: readonly string[] | undefined,
) {
  if (values?.length && label) {
    lines.push({ key, label, value: values.join(SEPARATOR) });
  }
}

function pushVideoSpecLines(
  lines: ModelSpecLine[],
  video: NonNullable<ModelSpec["video"]>,
  labels: ModelSpecLabels,
) {
  lines.push({
    key: "durations",
    label: labels.durationsLabel,
    value: video.durationsSeconds.map(labels.durationSeconds).join(SEPARATOR),
  });
  if (video.audioMode && labels.audioLabel && labels.audioMode) {
    lines.push({ key: "audio", label: labels.audioLabel, value: labels.audioMode(video.audioMode) });
  }
}

function pushMediaDetailLines(
  lines: ModelSpecLine[],
  image: ModelSpec["image"],
  video: ModelSpec["video"],
  labels: ModelSpecLabels,
) {
  pushReferenceLines(lines, labels, image, video);
  pushFrameLines(lines, labels.framesLabel, image?.aspectRatios ?? [], video?.aspectRatios ?? []);
  pushTierListLine(lines, "resolutions", labels.resolutionsLabel, image?.resolutions ?? video?.resolutions);
  pushTierListLine(lines, "qualities", labels.qualitiesLabel, image?.qualities);
  if (video) pushVideoSpecLines(lines, video, labels);
}

/** Builds compact display lines for the media species and managed pricing this model executes. */
export function buildModelSpecLines(
  spec: ModelSpec,
  kind: ModelKind,
  labels: ModelSpecLabels,
): ModelSpecLine[] {
  const lines: ModelSpecLine[] = [];
  pushMediaDetailLines(
    lines,
    kind === "image" ? spec.image : null,
    kind === "video" ? spec.video : null,
    labels,
  );
  pushPricingLine(lines, spec, kind, labels);
  return lines;
}
