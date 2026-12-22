import type { ModelSpec } from "../../../../../../shared/contracts/generated/ai/ModelSpec";

/** A catalogued image model carrying reference and aspect-ratio limits. */
export const CATALOG_IMAGE_SPEC: ModelSpec = {
  kind: "image",
  traits: [],
  image: {
    inputModes: ["text-to-image", "image-to-image", "multi-reference"],
    aspectRatios: ["1:1", "16:9"],
    maxReferenceImages: 3,
    maxBytesPerImage: 10 * 1024 * 1024,
  },
  video: null,
  provenance: "catalog",
};

/** A catalogued video model carrying reference, duration, and aspect-ratio limits. */
export const CATALOG_VIDEO_SPEC: ModelSpec = {
  kind: "video",
  traits: [],
  image: null,
  video: {
    inputModes: ["text-to-video", "first-last-frame"],
    aspectRatios: ["16:9"],
    durationsSeconds: [5, 10],
    maxReferenceImages: 1,
    maxBytesPerImage: 8 * 1024 * 1024,
  },
  provenance: "catalog",
};

/** A catalogued chat model with vision and tool traits. */
export const CATALOG_CHAT_SPEC: ModelSpec = {
  kind: "chat",
  traits: ["vision", "tools"],
  image: null,
  video: null,
  provenance: "catalog",
};

/** A model the catalog does not list, served by a provider whose API shape still carries media. */
export const PROTOCOL_MEDIA_SPEC: ModelSpec = {
  kind: "chat",
  traits: ["vision", "tools"],
  image: CATALOG_IMAGE_SPEC.image,
  video: CATALOG_VIDEO_SPEC.video,
  provenance: "protocol",
};

/** An identifier the catalog does not list: only the provider's API shape is known. */
export const PROTOCOL_TEXT_SPEC: ModelSpec = {
  kind: "chat",
  traits: ["vision"],
  image: null,
  video: null,
  provenance: "protocol",
};
