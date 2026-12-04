import type { LocalModelAvailability } from "../../../../shared/contracts/generated/ai/LocalModelAvailability";
import type { LocalModelCapability } from "../../../../shared/contracts/generated/ai/LocalModelCapability";
import type { LocalModelId } from "../../../../shared/contracts/generated/ai/LocalModelId";
import type { ImageOperationCapabilities } from "../../../../shared/contracts/generated/spaces/ImageOperationCapabilities";
import type { ImageOperationTargetOption } from "../../../../shared/contracts/generated/spaces/ImageOperationTargetOption";
import { createSpaceNode } from "../../canvas/core/node";
import { decideCreationIntents } from "../../derivation/catalog/creation-intent-definitions";
import type { SpaceImagePayload } from "../../model/nodes/node-payload";

/** One selected image with every derivation capability withheld. */
export function selectedImageIntents() {
  return decideCreationIntents({
    selectionCount: 1,
    semanticCount: 1,
    sourceCount: 1,
    imageCount: 1,
    canRemoveBackground: false,
    canDeriveImageSet: false,
    canAddVideoSubtitles: false,
  });
}

export function imageSourceNode() {
  const data: SpaceImagePayload = {
    kind: "image",
    title: "Image",
    fileName: "image.png",
    assetPath: "/managed/image.png",
    sourceRevision: "revision-1",
    intrinsicWidth: 1024,
    intrinsicHeight: 1024,
  };
  return { ...createSpaceNode(data, { x: 0, y: 0 }, "image"), data };
}

export function blockedImageCapabilities(): ImageOperationCapabilities {
  const blocked = { state: "blocked", reason: "configuration_incomplete" } as const;
  return {
    targets: [
      {
        execution: { type: "local", model: "lama", specId: "spec" },
        label: "MI-GAN",
        capability: "imageInpainting",
        availability: blocked,
        selected: true,
        maximumSide: null,
        maximumPixels: null,
      },
    ],
    remote: null,
    selection: blocked,
    depth: blocked,
    maskedRemoval: blocked,
    promptRemoval: blocked,
    upscale: blocked,
    multiAngle: blocked,
  };
}

export function localModelAvailability(
  id: LocalModelId,
  capability: LocalModelCapability,
  overrides: Partial<LocalModelAvailability> = {},
): LocalModelAvailability {
  return {
    id,
    name: id,
    capability,
    operations: [],
    referenceTranscript: "unused",
    referenceDuration: null,
    group: "images",
    essential: false,
    selected: false,
    selectable: true,
    fixed: false,
    totalBytes: 1024,
    installedBytes: 1024,
    installed: true,
    verified: true,
    memoryAdvisoryBytes: null,
    ...overrides,
  };
}

export function imageTargetOption(
  modelId: LocalModelId,
  capability: LocalModelCapability,
  overrides: Partial<ImageOperationTargetOption> = {},
): ImageOperationTargetOption {
  return {
    execution: { type: "local", model: modelId, specId: `${modelId}-spec` },
    label: modelId,
    capability,
    availability: { state: "ready" },
    selected: false,
    maximumSide: null,
    maximumPixels: null,
    ...overrides,
  };
}
