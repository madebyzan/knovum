import { minBy } from "es-toolkit";

import type { VideoInputMode } from "../../../../shared/contracts/generated/ai/VideoInputMode";
import { aspectRatioValue, type GeneratorRequest } from "./generator-kinds";
import { modeAcceptsPictures, pictureBudget, type GeneratorSpec } from "./generator-spec";

/** Which of the person's choices an executor change had to move. */
export type MovedGeneratorChoice =
  | "inputMode"
  | "aspectRatio"
  | "durationSeconds"
  | "resolution"
  | "quality"
  | "audio";

export interface GeneratorRequestFit {
  readonly request: GeneratorRequest;
  readonly moved: readonly MovedGeneratorChoice[];
}

/**
 * The closest request the newly chosen executor publishes that what the person already wrote still
 * satisfies. Their pictures are kept, so a mode that still carries them stays, and only a choice
 * the model does not publish moves. Nothing moves quietly: `moved` names what did, so the composer
 * can say so.
 */
function didOptionalChoiceMove(before: string | undefined, after: string | undefined): boolean {
  return before !== undefined && after !== undefined && before !== after;
}

function didAudioMove(before: boolean | undefined, after: boolean | undefined, spec: GeneratorSpec): boolean {
  if (before === undefined) return false;
  if (after !== undefined && before !== after) return true;
  return (before && spec.audioMode === "none") || (!before && spec.audioMode === "always");
}

function collectMovedChoices(
  before: GeneratorRequest,
  after: GeneratorRequest,
  spec: GeneratorSpec,
): MovedGeneratorChoice[] {
  const moved: MovedGeneratorChoice[] = [];
  if (after.inputMode !== before.inputMode) moved.push("inputMode");
  if (after.aspectRatio !== before.aspectRatio) moved.push("aspectRatio");
  if (after.durationSeconds !== before.durationSeconds) moved.push("durationSeconds");
  if (didOptionalChoiceMove(before.resolution, after.resolution)) moved.push("resolution");
  if (didOptionalChoiceMove(before.quality, after.quality)) moved.push("quality");
  if (didAudioMove(before.audio, after.audio, spec)) moved.push("audio");
  return moved;
}

export function fitGeneratorRequest(
  request: GeneratorRequest,
  spec: GeneratorSpec,
  pictures: number,
): GeneratorRequestFit {
  const next: GeneratorRequest = {
    ...request,
    inputMode: closestInputMode(request.inputMode, spec, pictures),
    aspectRatio: closestAspectRatio(request.aspectRatio, spec.aspectRatios),
    durationSeconds: closestDuration(request.durationSeconds, spec.durationsSeconds),
    resolution: fitOptionalChoice(request.resolution, spec.resolutions, spec.defaultResolution),
    quality: fitOptionalChoice(request.quality, spec.qualities, spec.defaultQuality),
    audio: fitAudioChoice(request.audio, spec),
  };

  return { request: next, moved: collectMovedChoices(request, next, spec) };
}

function fitOptionalChoice(
  current: string | undefined,
  published: readonly string[],
  defaultValue: string | undefined,
): string | undefined {
  if (published.length === 0) return undefined;
  if (current !== undefined && published.includes(current)) return current;
  return defaultValue ?? published[0];
}

function fitAudioChoice(current: boolean | undefined, spec: GeneratorSpec): boolean | undefined {
  if (spec.audioMode !== "optional") return undefined;
  return current ?? spec.defaultAudio ?? true;
}

/** The published mode the attached pictures still satisfy, nearest the one the person chose. */
function closestInputMode(current: VideoInputMode, spec: GeneratorSpec, pictures: number): VideoInputMode {
  const published = spec.inputModes;
  if (published.length === 0) return current;
  if (published.includes(current) && modeAcceptsPictures(current, spec, pictures)) return current;
  const satisfying = published.filter((mode) => modeAcceptsPictures(mode, spec, pictures));
  if (satisfying.length === 0)
    // Nothing published fits what is attached: keep the mode that carries the most of it, so no
    // picture is dropped, and let the composer say what has to go.
    return minBy(published, (mode) => -pictureBudget(mode, spec)) ?? current;
  return minBy(satisfying, (mode) => Math.abs(pictureBudget(mode, spec) - pictures)) ?? current;
}

/** The published frame nearest the one asked for; an empty list publishes no frame to check. */
function closestAspectRatio(current: string, published: readonly string[]) {
  if (published.length === 0 || published.includes(current)) return current;
  const wanted = aspectRatioValue(current);
  return minBy(published, (candidate) => Math.abs(aspectRatioValue(candidate) - wanted)) ?? current;
}

/** The published length nearest the one asked for. */
function closestDuration(current: number, published: readonly number[]) {
  if (published.length === 0 || published.includes(current)) return current;
  return minBy(published, (candidate) => Math.abs(candidate - current)) ?? current;
}
