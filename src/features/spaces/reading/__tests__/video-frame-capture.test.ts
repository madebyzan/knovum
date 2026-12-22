import { beforeEach, describe, expect, it, vi } from "vitest";

import { createSpaceNode } from "../../canvas/core/node";
import { knowledgeLocatorSchema } from "../../model/knowledge/schema/chunk";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import type { SpaceVideoPayload } from "../../model/nodes/node-payload";
import { captureVideoFrameToCanvas } from "../video-frame-capture";

const mocks = vi.hoisted(() => ({
  captureVideoFrameAsset: vi.fn<
    (
      sourcePath: string,
      timestampMs: number,
    ) => Promise<{
      path: string;
      sourceRevision: string;
      width: number;
      height: number;
    }>
  >(),
  addPassageNode:
    vi.fn<
      (payload: unknown, evidence: readonly { locator?: unknown }[]) => Promise<SpaceCanvasNode | undefined>
    >(),
}));

vi.mock("../../assets/asset-operations", () => ({
  captureVideoFrameAsset: mocks.captureVideoFrameAsset,
}));

vi.mock("../../session/import/passage-capture", () => ({
  addPassageNode: mocks.addPassageNode,
}));

describe("captureVideoFrameToCanvas", () => {
  beforeEach(() => {
    mocks.captureVideoFrameAsset.mockReset();
    mocks.addPassageNode.mockReset();
  });

  it("extracts a high-res frame and creates a Canvas Image Node with a valid media locator span", async () => {
    const videoNode = createSpaceNode<SpaceVideoPayload>(
      {
        kind: "video",
        title: "Architecture Talk",
        fileName: "talk.mp4",
        assetPath: "/spaces/talk.mp4",
        sourceRevision: "sha256:video1",
      },
      { x: 0, y: 0 },
      "vid-1",
    );
    const createdNode = createSpaceNode(
      {
        kind: "image",
        title: "Architecture Talk · 1:25",
        fileName: "video-frame-85s.png",
        assetPath: "/spaces/video-frame-1.png",
        sourceRevision: "sha256:frame1",
        intrinsicWidth: 1920,
        intrinsicHeight: 1080,
      },
      { x: 100, y: 0 },
      "img-1",
    );
    mocks.captureVideoFrameAsset.mockResolvedValue({
      path: "/spaces/video-frame-1.png",
      sourceRevision: "sha256:frame1",
      width: 1920,
      height: 1080,
    });
    mocks.addPassageNode.mockResolvedValue(createdNode);

    const result = await captureVideoFrameToCanvas(videoNode, 85_420);

    expect(result).toBe(createdNode);
    expect(mocks.captureVideoFrameAsset).toHaveBeenCalledExactlyOnceWith("/spaces/talk.mp4", 85_420);
    expect(mocks.addPassageNode).toHaveBeenCalledExactlyOnceWith(
      {
        kind: "image",
        title: "Architecture Talk · 1:25",
        fileName: "video-frame-85s.png",
        assetPath: "/spaces/video-frame-1.png",
        sourceRevision: "sha256:frame1",
        intrinsicWidth: 1920,
        intrinsicHeight: 1080,
      },
      [
        {
          nodeId: "vid-1",
          quote: "Video · 1:25",
          locator: {
            sourceRevision: "sha256:video1",
            location: { kind: "media", startMs: 85_420, endMs: 86_420 },
            quote: { exact: "Video · 1:25" },
          },
        },
      ],
    );
    const [, evidence] = mocks.addPassageNode.mock.calls[0]!;
    expect(() => knowledgeLocatorSchema.parse(evidence[0]?.locator)).not.toThrow();
  });

  it("produces a valid positive media locator span when capturing at 0ms", async () => {
    const videoNode = createSpaceNode<SpaceVideoPayload>(
      {
        kind: "video",
        title: "Intro",
        fileName: "intro.mp4",
        assetPath: "/spaces/intro.mp4",
        sourceRevision: "sha256:intro",
      },
      { x: 0, y: 0 },
      "vid-0",
    );
    mocks.captureVideoFrameAsset.mockResolvedValue({
      path: "/spaces/video-frame-0.png",
      sourceRevision: "sha256:frame0",
      width: 1280,
      height: 720,
    });
    mocks.addPassageNode.mockResolvedValue(undefined);

    await captureVideoFrameToCanvas(videoNode, 0);

    const [, evidence] = mocks.addPassageNode.mock.calls[0]!;
    expect(evidence[0]?.locator).toEqual({
      sourceRevision: "sha256:intro",
      location: { kind: "media", startMs: 0, endMs: 1_000 },
      quote: { exact: "Video · 0:00" },
    });
    expect(() => knowledgeLocatorSchema.parse(evidence[0]?.locator)).not.toThrow();
  });
});
