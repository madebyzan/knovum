import { describe, expect, it } from "vitest";

import type { ModelSpec } from "../../../../shared/contracts/generated/ai/ModelSpec";
import type { VideoModelSpec } from "../../../../shared/contracts/generated/ai/VideoModelSpec";
import { MAX_CREATION_SOURCES } from "../../actions/catalog/creation-source";
import {
  generatorSpec,
  modeAcceptsPictures,
  pictureBudget,
  referenceCapacity,
} from "../generators/generator-spec";

function published(video: Partial<VideoModelSpec>, image: ModelSpec["image"] = null): ModelSpec {
  return {
    kind: image ? "image" : "video",
    traits: [],
    video: {
      inputModes: ["text-to-video", "first-last-frame"],
      aspectRatios: ["16:9", "9:16"],
      durationsSeconds: [5, 10],
      maxReferenceImages: 4,
      maxBytesPerImage: 1024,
      ...video,
    },
    image,
    provenance: "catalog",
  };
}

describe("generatorSpec", () => {
  it("offers a video model's own modes, frames, lengths, resolutions, audio mode and reference budget", () => {
    expect(generatorSpec("video", published({}))).toEqual({
      inputModes: ["text-to-video", "first-last-frame"],
      aspectRatios: ["16:9", "9:16"],
      durationsSeconds: [5, 10],
      resolutions: [],
      defaultResolution: undefined,
      qualities: [],
      defaultQuality: undefined,
      audioMode: undefined,
      defaultAudio: undefined,
      maxReferenceImages: 4,
    });
  });

  it("offers no frame choice for a model that takes its frame from the picture", () => {
    expect(generatorSpec("video", published({ aspectRatios: [] })).aspectRatios).toEqual([]);
  });

  it("offers the whole product vocabulary while no model has answered", () => {
    const spec = generatorSpec("video", undefined);
    expect(spec.inputModes).toEqual([
      "text-to-video",
      "image-to-video",
      "first-last-frame",
      "reference-images",
    ]);
    expect(spec.aspectRatios).toEqual(["1:1", "16:9", "9:16", "4:3", "3:4"]);
    expect(spec.durationsSeconds).toEqual([5, 10, 15]);
    expect(spec.maxReferenceImages).toBe(10);
  });

  it("offers an image model's own frames, resolutions and qualities", () => {
    const spec = generatorSpec(
      "image",
      published(
        {},
        {
          inputModes: ["text-to-image", "multi-reference"],
          aspectRatios: ["3:2", "2:3"],
          resolutions: ["1K", "2K", "4K"],
          defaultResolution: "2K",
          qualities: ["low", "medium", "high"],
          defaultQuality: "medium",
          maxReferenceImages: 3,
          maxBytesPerImage: 1024,
        },
      ),
    );
    expect(spec).toEqual({
      inputModes: [],
      aspectRatios: ["3:2", "2:3"],
      durationsSeconds: [],
      resolutions: ["1K", "2K", "4K"],
      defaultResolution: "2K",
      qualities: ["low", "medium", "high"],
      defaultQuality: "medium",
      audioMode: undefined,
      defaultAudio: undefined,
      maxReferenceImages: 3,
    });
  });

  it("offers a document nothing: a page is read, not framed, and does not play", () => {
    expect(generatorSpec("document", undefined)).toEqual({
      inputModes: [],
      aspectRatios: [],
      durationsSeconds: [],
      resolutions: [],
      defaultResolution: undefined,
      qualities: [],
      defaultQuality: undefined,
      audioMode: undefined,
      defaultAudio: undefined,
      maxReferenceImages: MAX_CREATION_SOURCES,
    });
  });
});

describe("referenceCapacity", () => {
  it("allows video generators to attach knowledge sources up to the product ceiling across all modes", () => {
    expect(referenceCapacity("video", generatorSpec("video", published({})))).toBe(MAX_CREATION_SOURCES);
    expect(
      referenceCapacity("video", generatorSpec("video", published({ inputModes: ["text-to-video"] }))),
    ).toBe(MAX_CREATION_SOURCES);
  });

  it("is the model's own picture budget for an image generator that takes pixel references", () => {
    const spec = generatorSpec(
      "image",
      published(
        {},
        {
          inputModes: ["image-to-image"],
          aspectRatios: ["1:1"],
          maxReferenceImages: 1,
          maxBytesPerImage: 1024,
        },
      ),
    );
    expect(referenceCapacity("image", spec)).toBe(1);
  });

  it("does not narrow how many sources a document reads", () => {
    expect(referenceCapacity("document", generatorSpec("document", undefined))).toBe(MAX_CREATION_SOURCES);
  });
});

describe("pictureBudget", () => {
  const spec = generatorSpec("video", published({}));

  it("carries the frames a mode names, and a reference set up to the model's budget", () => {
    expect(pictureBudget("text-to-video", spec)).toBe(0);
    expect(pictureBudget("image-to-video", spec)).toBe(1);
    expect(pictureBudget("first-last-frame", spec)).toBe(2);
    expect(pictureBudget("reference-images", spec)).toBe(4);
  });

  it("accepts extra pictures as text knowledge in text/frame modes and enforces bounds in reference-images", () => {
    expect(modeAcceptsPictures("text-to-video", spec, 0)).toBe(true);
    expect(modeAcceptsPictures("text-to-video", spec, 2)).toBe(true);
    expect(modeAcceptsPictures("image-to-video", spec, 0)).toBe(false);
    expect(modeAcceptsPictures("image-to-video", spec, 1)).toBe(true);
    expect(modeAcceptsPictures("image-to-video", spec, 3)).toBe(true);
    expect(modeAcceptsPictures("first-last-frame", spec, 1)).toBe(false);
    expect(modeAcceptsPictures("first-last-frame", spec, 2)).toBe(true);
    expect(modeAcceptsPictures("first-last-frame", spec, 3)).toBe(true);
    expect(modeAcceptsPictures("reference-images", spec, 0)).toBe(false);
    expect(modeAcceptsPictures("reference-images", spec, 4)).toBe(true);
    expect(modeAcceptsPictures("reference-images", spec, 5)).toBe(false);
  });
});
