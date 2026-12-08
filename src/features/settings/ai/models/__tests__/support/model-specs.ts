import type { ModelSpec } from "../../../../../../shared/contracts/generated/ai/ModelSpec";

/** A catalogued image and video model, carrying every limit the inspection renders. */
export const CATALOG_MEDIA_SPEC: ModelSpec = {
  capabilities: ["text-generation", "vision-understanding", "image-generation"],
  image: {
    inputModes: ["text-to-image", "image-to-image", "multi-reference"],
    aspectRatios: ["1:1", "16:9"],
    maxReferenceImages: 3,
    maxBytesPerImage: 10 * 1024 * 1024,
  },
  video: {
    inputModes: ["text-to-video", "first-last-frame"],
    aspectRatios: ["16:9"],
    durationsSeconds: [5, 10],
    maxReferenceImages: 1,
    maxBytesPerImage: 8 * 1024 * 1024,
  },
  provenance: "catalog",
};

/** A model the catalog does not list, served by a provider whose API shape still carries media. */
export const PROTOCOL_MEDIA_SPEC: ModelSpec = {
  ...CATALOG_MEDIA_SPEC,
  provenance: "protocol",
};

/** An identifier the catalog does not list: only the provider's API shape is known. */
export const PROTOCOL_TEXT_SPEC: ModelSpec = {
  capabilities: ["text-generation", "vision-understanding"],
  image: null,
  video: null,
  provenance: "protocol",
};
