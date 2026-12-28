import type { RoutingPurpose } from "../../../../shared/contracts/generated/ai/RoutingPurpose";
import type { VideoInputMode } from "../../../../shared/contracts/generated/ai/VideoInputMode";
import { contentFootprints } from "../../../../shared/contracts/generated/spaces/contract-values";
import type { DocumentOutputFormat } from "../../../../shared/contracts/generated/spaces/DocumentOutputFormat";
import type { StrictOmit } from "../../../../shared/contracts/strict-omit";
import type { SpaceNodeKind } from "../../model/nodes/node-payload";

/** What a person has asked a generator for. */
export interface GeneratorRequest {
  prompt: string;
  /** What a video model generates from; the other kinds have no such choice. */
  inputMode: VideoInputMode;
  aspectRatio: string;
  durationSeconds: number;
  /** Optional output resolution tier declared by the chosen model's spec (e.g. "2K", "1080p"). */
  resolution?: string | undefined;
  /** Optional image quality tier declared by the chosen model's spec (e.g. "medium", "high"). */
  quality?: string | undefined;
  /** Optional synchronized audio toggle for video models whose spec declares `audioMode: "optional"`. */
  audio?: boolean | undefined;
  /** Deliverable format for document generation; ignored by image and video generators. */
  outputFormat: DocumentOutputFormat;
}

interface GeneratorKindDefinition {
  /** The Action a generation starts. */
  actionId: string;
  /** The kind of node it makes, which is also how it is pictured. */
  output: SpaceNodeKind;
  /** Which executors can run it. */
  purpose: RoutingPurpose;
  /**
   * What a freshly opened generator asks for, before the chosen model narrows it. Its frame is
   * also the one the canvas rectangle is drawn at, which is all a document's "3:4" ever is.
   */
  openingRequest: StrictOmit<GeneratorRequest, "prompt">;
  parameters(title: string, request: GeneratorRequest): Record<string, unknown>;
}

/**
 * The mode and length a generator opens at. Only a video request carries either; the other kinds
 * hold them because one interface describes every request, and never send them.
 */
const OPENING_REQUEST = {
  inputMode: "text-to-video",
  durationSeconds: 5,
  outputFormat: "markdown",
} as const;

/**
 * Everything a generator can make. One entry per output: the Action it starts, the executors it
 * needs, and how its request is spelled out. Adding an output is adding an entry.
 *
 * The choices an output offers are not here: they belong to the model that runs it, and come from
 * its spec (`generator-spec.ts`). What an entry carries is only the frame its canvas rectangle is
 * drawn at before a model says otherwise — a document is a page, which nothing frames.
 */
export const GENERATOR_KINDS = {
  image: {
    actionId: "generate-image",
    output: "image",
    purpose: "image-generation",
    openingRequest: { ...OPENING_REQUEST, aspectRatio: "1:1" },
    parameters: (title, { prompt, aspectRatio, resolution, quality }) => ({
      title,
      prompt,
      aspectRatio,
      ...(resolution ? { resolution } : {}),
      ...(quality ? { quality } : {}),
    }),
  },
  video: {
    actionId: "generate-video",
    output: "video",
    purpose: "video-generation",
    openingRequest: { ...OPENING_REQUEST, aspectRatio: "16:9" },
    parameters: (title, { prompt, inputMode, aspectRatio, durationSeconds, resolution, audio }) => ({
      title,
      prompt,
      inputMode,
      aspectRatio,
      durationSeconds,
      ...(resolution ? { resolution } : {}),
      ...(audio !== undefined ? { audio } : {}),
    }),
  },
  document: {
    actionId: "generate-document",
    output: "markdown",
    purpose: "agent",
    openingRequest: { ...OPENING_REQUEST, aspectRatio: "3:4" },
    parameters: (title, { prompt, outputFormat }) => ({ title, purpose: prompt, outputFormat }),
  },
} as const satisfies Record<string, GeneratorKindDefinition>;

export type GeneratorKind = keyof typeof GENERATOR_KINDS;
export const GENERATOR_KIND_IDS = Object.keys(GENERATOR_KINDS) as GeneratorKind[];

/** Matches each generator's frame to the default canvas footprint its output actually occupies. */
const FRAME_LONG_EDGE_BY_KIND: Record<GeneratorKind, number> = {
  image: contentFootprints.image.preferredLongEdge,
  video: contentFootprints.video.preferredLongEdge,
  document: contentFootprints.file.preferredLongEdge,
};

/** The two numbers a ratio is written as. */
function ratioSides(aspectRatio: string): [number, number] {
  const [width = 1, height = 1] = aspectRatio.split(":").map(Number);
  return [width, height];
}

/** How wide a frame is against how tall, as the ratio names it. */
export function aspectRatioValue(aspectRatio: string) {
  const [width, height] = ratioSides(aspectRatio);
  return width / height;
}

export function generatorFrameSize(kind: GeneratorKind, aspectRatio: string) {
  const [width, height] = ratioSides(aspectRatio);
  const scale = FRAME_LONG_EDGE_BY_KIND[kind] / Math.max(width, height);
  return { width: width * scale, height: height * scale };
}

/** A result is named for what was asked: the prompt's first line, as long as a title reads. */
export function generatorTitle(prompt: string) {
  const [line = ""] = prompt.trim().split("\n");
  const title = line.trim();
  return title.length > 60 ? `${title.slice(0, 59).trimEnd()}…` : title;
}
