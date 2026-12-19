import type { ImageModelSpec } from "../../../../shared/contracts/generated/ai/ImageModelSpec";
import type { ModelSpec } from "../../../../shared/contracts/generated/ai/ModelSpec";
import type { VideoInputMode } from "../../../../shared/contracts/generated/ai/VideoInputMode";
import type { VideoModelSpec } from "../../../../shared/contracts/generated/ai/VideoModelSpec";
import {
  imageAspectRatios,
  videoAspectRatios,
  videoInputModes,
} from "../../../../shared/contracts/generated/core/contract-values";
import { MAX_CREATION_SOURCES } from "../../actions/catalog/creation-source";
import type { GeneratorKind } from "./generator-kinds";

/**
 * The lengths a duration control offers while no model narrows them, the same three the catalog
 * materialises a span into. A model always carries its own, so this is what an external Agent —
 * which has no spec to ask — is offered.
 */
const AGENT_VIDEO_LENGTHS = [5, 10, 15];

/** How many pictures an external Agent's video request carries at most. */
const AGENT_PICTURE_BUDGET = 10;

/** A page: a document is read, not framed, and does not play, so there is nothing to choose. */
const UNFRAMED: GeneratorSpec = {
  inputModes: [],
  aspectRatios: [],
  durationsSeconds: [],
  maxReferenceImages: MAX_CREATION_SOURCES,
};

/**
 * What the executor a generator points at accepts: the choices its composer may offer and the
 * pictures each choice carries. A model's own spec is the authority; where there is none — a
 * desktop Agent, or a spec still on its way — the product's whole vocabulary stands instead, so
 * no surface invents a list of its own and nothing is narrowed on a guess.
 */
export interface GeneratorSpec {
  /** The input modes offered; empty for a kind that has no such choice. */
  readonly inputModes: readonly VideoInputMode[];
  /**
   * The frames offered; empty when there is none to choose. A model that takes its frame from the
   * picture it is given publishes none, and the request still has to carry a ratio: it carries the
   * one the canvas frame is drawn at, which is a drawing value and not a choice this offers.
   */
  readonly aspectRatios: readonly string[];
  /** The lengths offered; empty when the output does not play. */
  readonly durationsSeconds: readonly number[];
  /** How many pictures `reference-images` carries; the frame modes carry the frames they name. */
  readonly maxReferenceImages: number;
}

export function generatorSpec(kind: GeneratorKind, published: ModelSpec | undefined): GeneratorSpec {
  if (kind === "video") return videoSpec(published?.video);
  if (kind === "image") return imageSpec(published?.image);
  return UNFRAMED;
}

function videoSpec(video: VideoModelSpec | null | undefined): GeneratorSpec {
  return {
    inputModes: video?.inputModes ?? videoInputModes,
    aspectRatios: video?.aspectRatios ?? videoAspectRatios,
    durationsSeconds: video?.durationsSeconds ?? AGENT_VIDEO_LENGTHS,
    maxReferenceImages: video?.maxReferenceImages ?? AGENT_PICTURE_BUDGET,
  };
}

/** An image generator has no mode to choose: what it takes is what the person attaches. */
function imageSpec(image: ImageModelSpec | null | undefined): GeneratorSpec {
  return {
    inputModes: [],
    aspectRatios: image?.aspectRatios ?? imageAspectRatios,
    durationsSeconds: [],
    maxReferenceImages: image?.maxReferenceImages ?? MAX_CREATION_SOURCES,
  };
}

/**
 * How many references a generator may attach: every generator (document, image, and video) can
 * ground its prompt in Space knowledge sources up to the product ceiling. Visual-pixel limits are
 * enforced only for modes that transmit raw pixels to the executor.
 */
export function referenceCapacity(kind: GeneratorKind, spec: GeneratorSpec): number {
  if (kind === "document" || kind === "video") return MAX_CREATION_SOURCES;
  return spec.maxReferenceImages > 0 ? spec.maxReferenceImages : MAX_CREATION_SOURCES;
}

/** How many visual-pixel frames one video mode transmits directly to the video executor. */
export function pictureBudget(mode: VideoInputMode, spec: GeneratorSpec) {
  switch (mode) {
    case "text-to-video":
      return 0;
    case "image-to-video":
      return 1;
    case "first-last-frame":
      return 2;
    case "reference-images":
      return spec.maxReferenceImages;
  }
}

/**
 * Whether a number of attached pictures satisfies a video mode:
 * - `text-to-video` always accepts attached images (they ground the prompt through indexed visual
 *   knowledge without sending raw frames);
 * - `image-to-video` and `first-last-frame` require at least their named frames (extra images
 *   still ground the prompt as knowledge sources);
 * - `reference-images` transmits all attached images directly, so it stays within `1..=budget`.
 */
export function modeAcceptsPictures(mode: VideoInputMode, spec: GeneratorSpec, pictures: number) {
  const budget = pictureBudget(mode, spec);
  if (mode === "text-to-video") return true;
  if (mode === "reference-images") return pictures >= 1 && pictures <= budget;
  return pictures >= budget;
}
