export const mediaDynamicLocaleKeyGroups = [
  {
    prefix: "spaces.media.imageEditor.adjustGroups.",
    owner: "features/spaces/media",
    reason: "Image adjustment controls select groups from the editor's adjustment catalog.",
  },
  {
    prefix: "spaces.media.imageEditor.adjustments.",
    owner: "features/spaces/media",
    reason: "Image adjustment identifiers select labels from the editor's adjustment catalog.",
  },
  {
    prefix: "spaces.media.imageEditor.angle.modes.",
    owner: "features/spaces/media",
    reason: "The active image-angle adjustment mode selects its label.",
  },
  {
    prefix: "spaces.media.imageEditor.angle.zoomLevels.",
    owner: "features/spaces/media",
    reason: "Image-angle framing zoom values select their localized labels.",
  },
  {
    prefix: "spaces.media.imageEditor.removeObject.modes.",
    owner: "features/spaces/media",
    reason: "Object removal input mode selects the corresponding label.",
  },
  {
    prefix: "spaces.media.videoEditor.captions.templates.",
    owner: "features/spaces/media",
    reason: "Caption template identifiers select their presentation labels.",
  },
  {
    prefix: "spaces.media.videoEditor.text.alignments.",
    owner: "features/spaces/media",
    reason: "Video text alignment values select the matching label.",
  },
  {
    prefix: "spaces.media.videoEditor.text.presets.",
    owner: "features/spaces/media",
    reason: "Video text preset identifiers select their presentation labels.",
  },
  {
    prefix: "spaces.media.videoEditor.transitions.kinds.",
    owner: "features/spaces/media",
    reason: "Video transition type identifiers select the corresponding transition label.",
  },
  {
    prefix: "spaces.media.recording.problems.",
    owner: "features/spaces/media",
    reason: "Recording failure codes select the actionable problem explanation.",
  },
] as const;
