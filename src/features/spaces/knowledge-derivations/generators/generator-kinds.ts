import type { RoutingPurpose } from "../../../../shared/contracts/generated/RoutingPurpose";
import type { VideoInputMode } from "../../../../shared/contracts/generated/VideoInputMode";

export type GeneratorKind = "image" | "video" | "document";
export type VideoDuration = 5 | 10 | 15;

export interface GeneratorParameters {
  prompt: string;
  aspectRatio: string;
  durationSeconds: number;
  videoInputMode: VideoInputMode;
}

export interface ImageGeneratorParameters extends Omit<GeneratorParameters, "videoInputMode"> {}
export interface VideoGeneratorParameters extends GeneratorParameters {}

export const GENERATOR_KINDS = {
  image: {
    purpose: "image-generation" satisfies RoutingPurpose,
    aspectRatios: ["1:1", "3:2", "2:3", "16:9", "9:16"],
    durations: [],
    parameters: (title: string, value: ImageGeneratorParameters) => ({
      title,
      prompt: value.prompt,
      aspectRatio: value.aspectRatio,
    }),
  },
  video: {
    purpose: "video-generation" satisfies RoutingPurpose,
    aspectRatios: ["16:9", "9:16", "1:1"],
    durations: [5, 10, 15],
    parameters: (title: string, value: VideoGeneratorParameters) => ({
      title,
      prompt: value.prompt,
      aspectRatio: value.aspectRatio,
      durationSeconds: value.durationSeconds,
      mode: value.videoInputMode,
    }),
  },
  document: {
    purpose: "knowledge" satisfies RoutingPurpose,
    aspectRatios: [],
    durations: [],
    parameters: (title: string, value: ImageGeneratorParameters) => ({
      title,
      prompt: value.prompt,
    }),
  },
} as const;
