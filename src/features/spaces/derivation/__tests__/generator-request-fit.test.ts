import { describe, expect, it } from "vitest";

import type { VideoModelSpec } from "../../../../shared/contracts/generated/ai/VideoModelSpec";
import type { GeneratorRequest } from "../generators/generator-kinds";
import { fitGeneratorRequest } from "../generators/generator-request-fit";
import { generatorSpec } from "../generators/generator-spec";

function request(overrides: Partial<GeneratorRequest> = {}): GeneratorRequest {
  return {
    prompt: "A harbour at dawn",
    inputMode: "first-last-frame",
    aspectRatio: "16:9",
    durationSeconds: 15,
    outputFormat: "markdown",
    ...overrides,
  };
}

function spec(video: Partial<VideoModelSpec>) {
  return generatorSpec("video", {
    kind: "video",
    traits: [],
    image: null,
    video: {
      inputModes: ["text-to-video", "image-to-video", "reference-images"],
      aspectRatios: ["1:1", "9:16"],
      durationsSeconds: [5, 10],
      maxReferenceImages: 4,
      maxBytesPerImage: 1024,
      ...video,
    },
    provenance: "catalog",
  });
}

describe("fitGeneratorRequest", () => {
  it("leaves alone what the new model publishes", () => {
    const published = spec({
      inputModes: ["first-last-frame"],
      aspectRatios: ["16:9"],
      durationsSeconds: [15],
    });
    expect(fitGeneratorRequest(request(), published, 2)).toEqual({ request: request(), moved: [] });
  });

  it("keeps a mode the attached pictures still satisfy", () => {
    const published = spec({ inputModes: ["text-to-video", "image-to-video"] });
    const fit = fitGeneratorRequest(request({ inputMode: "image-to-video" }), published, 1);
    expect(fit.request.inputMode).toBe("image-to-video");
    expect(fit.moved).not.toContain("inputMode");
  });

  it("moves to the nearest mode that still carries the attached pictures", () => {
    const published = spec({
      inputModes: ["text-to-video", "image-to-video", "reference-images"],
      aspectRatios: ["16:9"],
      durationsSeconds: [15],
    });
    const fit = fitGeneratorRequest(request(), published, 1);
    expect(fit.request.inputMode).toBe("image-to-video");
    expect(fit.moved).toEqual(["inputMode"]);
  });

  it("keeps the widest published mode when nothing published carries the pictures", () => {
    const published = spec({
      inputModes: ["text-to-video", "image-to-video"],
      aspectRatios: ["16:9"],
      durationsSeconds: [15],
    });
    const fit = fitGeneratorRequest(request(), published, 3);
    expect(fit.request.inputMode).toBe("image-to-video");
    expect(fit.moved).toEqual(["inputMode"]);
  });

  it("moves an unpublished frame and length to the nearest published one, and says so", () => {
    const fit = fitGeneratorRequest(request({ inputMode: "text-to-video" }), spec({}), 0);
    expect(fit.request.aspectRatio).toBe("1:1");
    expect(fit.request.durationSeconds).toBe(10);
    expect(fit.moved).toEqual(["aspectRatio", "durationSeconds"]);
  });

  it("leaves the frame alone when the model takes it from the picture", () => {
    const takesFrameFromPicture = spec({
      aspectRatios: [],
      inputModes: ["first-last-frame"],
      durationsSeconds: [15],
    });
    const fit = fitGeneratorRequest(request(), takesFrameFromPicture, 2);
    expect(fit.request.aspectRatio).toBe("16:9");
    expect(fit.moved).toEqual([]);
  });

  it("keeps the prompt and never narrows a mode the model publishes", () => {
    const fit = fitGeneratorRequest(
      request({ inputMode: "reference-images", durationSeconds: 10 }),
      spec({ inputModes: ["reference-images"], aspectRatios: ["16:9"], durationsSeconds: [10] }),
      3,
    );
    expect(fit.request.prompt).toBe("A harbour at dawn");
    expect(fit.moved).toEqual([]);
  });

  it("fits resolution and audio to the new model spec and clears unsupported options", () => {
    const withOptions = spec({
      inputModes: ["text-to-video"],
      aspectRatios: ["16:9"],
      durationsSeconds: [10],
      resolutions: ["720p", "1080p"],
      defaultResolution: "720p",
      audioMode: "optional",
      defaultAudio: true,
    });
    const moved = fitGeneratorRequest(
      request({ inputMode: "text-to-video", durationSeconds: 10, resolution: "4K", audio: false }),
      withOptions,
      0,
    );
    expect(moved.request.resolution).toBe("720p");
    expect(moved.request.audio).toBe(false);
    expect(moved.moved).toEqual(["resolution"]);

    const silentSpec = spec({
      inputModes: ["text-to-video"],
      aspectRatios: ["16:9"],
      durationsSeconds: [10],
    });
    const cleared = fitGeneratorRequest(
      request({ inputMode: "text-to-video", durationSeconds: 10, resolution: "1080p", audio: true }),
      silentSpec,
      0,
    );
    expect(cleared.request.resolution).toBeUndefined();
    expect(cleared.request.audio).toBeUndefined();
    expect(cleared.moved).toEqual([]);
  });
});
