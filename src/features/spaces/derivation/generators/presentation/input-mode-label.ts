import type { VideoInputMode } from "../../../../../shared/contracts/generated/ai/VideoInputMode";

/**
 * The single label source for the video input modes. The mode choice and anything that has to name
 * a mode read from here, so one translation renames it everywhere.
 */
export const VIDEO_INPUT_MODE_LABELS: Record<VideoInputMode, string> = {
  "text-to-video": "spaces.creation.generator.inputModes.textToVideo",
  "image-to-video": "spaces.creation.generator.inputModes.imageToVideo",
  "first-last-frame": "spaces.creation.generator.inputModes.firstLastFrame",
  "reference-images": "spaces.creation.generator.inputModes.referenceImages",
};
