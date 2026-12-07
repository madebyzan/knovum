import type { VideoInputMode } from "../../../../shared/contracts/generated/ai/VideoInputMode";
import { aspectRatioValue, type GeneratorRequest } from "./generator-kinds";
import { modeAcceptsPictures, pictureBudget, type GeneratorSpec } from "./generator-spec";

/** Which of the person's choices an executor change had to move. */
export type MovedGeneratorChoice = "inputMode" | "aspectRatio" | "durationSeconds";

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
export function fitGeneratorRequest(
  request: GeneratorRequest,
  spec: GeneratorSpec,
  pictures: number,
): GeneratorRequestFit {
  const fitted = {
    inputMode: closestInputMode(request.inputMode, spec, pictures),
    aspectRatio: closestAspectRatio(request.aspectRatio, spec.aspectRatios),
    durationSeconds: closestDuration(request.durationSeconds, spec.durationsSeconds),
  };
  const moved = (Object.keys(fitted) as readonly MovedGeneratorChoice[]).filter(
    (choice) => fitted[choice] !== request[choice],
  );
  return { request: { ...request, ...fitted }, moved };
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
    return nearest(published, (mode) => -pictureBudget(mode, spec));
  return nearest(satisfying, (mode) => Math.abs(pictureBudget(mode, spec) - pictures));
}

/** The published frame nearest the one asked for; an empty list publishes no frame to check. */
function closestAspectRatio(current: string, published: readonly string[]) {
  if (published.length === 0 || published.includes(current)) return current;
  const wanted = aspectRatioValue(current);
  return nearest(published, (candidate) => Math.abs(aspectRatioValue(candidate) - wanted));
}

/** The published length nearest the one asked for. */
function closestDuration(current: number, published: readonly number[]) {
  if (published.length === 0 || published.includes(current)) return current;
  return nearest(published, (candidate) => Math.abs(candidate - current));
}

/** The candidate a measure ranks lowest, keeping the first of equals in publication order. */
function nearest<T>(candidates: readonly T[], measure: (candidate: T) => number): T {
  return candidates.reduce((closest, candidate) =>
    measure(candidate) < measure(closest) ? candidate : closest,
  );
}
