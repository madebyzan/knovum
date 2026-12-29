import { describe, expect, it } from "vitest";

import type { PublishSourceNode } from "../../../../shared/contracts/generated/spaces/PublishSourceNode";
import type { StagedPublishAsset } from "../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import {
  buildAiSourceFragments,
  createSourceInclusion,
  isMediaMetadataOnlySource,
  pickPrimaryVisualAssetPath,
} from "../source-inclusion";

function makeNode(overrides: Partial<PublishSourceNode> = {}): PublishSourceNode {
  return {
    nodeId: "node-1",
    spaceId: "space-1",
    kind: "video",
    title: "Antigravity + Stitch Demo",
    ownText: "",
    quotedExcerpts: [],
    citations: [],
    assets: [],
    linkedNodes: [],
    isPrivateSource: true,
    ...overrides,
  };
}

describe("source-inclusion multimodal & media-only grounding", () => {
  it("emits a grounded [MEDIA_METADATA_ONLY] fragment for an unanalyzed video node", () => {
    const videoNode = makeNode({
      kind: "video",
      assets: [
        {
          assetId: "node-asset-node-1",
          nodeId: "node-1",
          fileName: "stitch-demo.mp4",
          mimeType: "video/mp4",
          width: 1920,
          height: 1080,
          durationSeconds: 586,
          thumbnailPath: "/cache/previews/poster.png",
          byteSize: 64_100_000,
          assetPath: "/spaces/assets/stitch-demo.mp4",
          kind: "video",
        },
      ],
    });
    const inclusion = createSourceInclusion(videoNode);
    expect(isMediaMetadataOnlySource(videoNode)).toBe(true);

    const fragments = buildAiSourceFragments([inclusion]);
    expect(fragments).toHaveLength(1);
    expect(fragments[0]!.authorKind).toBe("quoted_source");
    expect(fragments[0]!.content).toContain("[MEDIA_METADATA_ONLY]");
    expect(fragments[0]!.content).toContain("Kind: video");
    expect(fragments[0]!.content).toContain("Title: Antigravity + Stitch Demo");
    expect(fragments[0]!.content).toContain("duration 9:46");
    expect(fragments[0]!.content).toContain("1920x1080");
    expect(pickPrimaryVisualAssetPath([inclusion])).toBe("/cache/previews/poster.png");
  });

  it("emits a metadata fragment for unanalyzed audio without visual assets", () => {
    const audioNode = makeNode({
      kind: "audio",
      title: "Founder Voice Memo",
    });
    const inclusion = createSourceInclusion(audioNode);
    expect(isMediaMetadataOnlySource(audioNode)).toBe(true);

    const fragments = buildAiSourceFragments([inclusion]);
    expect(fragments).toHaveLength(1);
    expect(fragments[0]!.content).toContain("[MEDIA_METADATA_ONLY]");
    expect(fragments[0]!.content).toContain("Founder Voice Memo");
    expect(pickPrimaryVisualAssetPath([inclusion])).toBeUndefined();
  });

  it("respects user toggling off text on a text-rich note without falling back to metadata", () => {
    const note = makeNode({
      kind: "note",
      title: "Private Thoughts",
      ownText: "Real written content",
      isPrivateSource: false,
    });
    const inclusion = createSourceInclusion(note);
    inclusion.includeOwnNotes = false;

    expect(isMediaMetadataOnlySource(note)).toBe(false);
    expect(buildAiSourceFragments([inclusion])).toHaveLength(0);
  });

  it("prefers image source assets over video thumbnails and falls back to extra staged assets", () => {
    const videoInclusion = createSourceInclusion(
      makeNode({
        nodeId: "v1",
        kind: "video",
        assets: [
          {
            assetId: "a-v1",
            nodeId: "v1",
            fileName: "v.mp4",
            mimeType: "video/mp4",
            width: 1920,
            height: 1080,
            durationSeconds: 30,
            thumbnailPath: "/previews/v.png",
            byteSize: 1000,
            assetPath: "/assets/v.mp4",
            kind: "video",
          },
        ],
      }),
    );
    const imageInclusion = createSourceInclusion(
      makeNode({
        nodeId: "i1",
        kind: "image",
        assets: [
          {
            assetId: "a-i1",
            nodeId: "i1",
            fileName: "hero.png",
            mimeType: "image/png",
            width: 1200,
            height: 800,
            durationSeconds: null,
            thumbnailPath: null,
            byteSize: 500,
            assetPath: "/assets/hero.png",
            kind: "image",
          },
        ],
      }),
    );
    expect(pickPrimaryVisualAssetPath([videoInclusion, imageInclusion])).toBe("/assets/hero.png");

    const extraCover: StagedPublishAsset = {
      assetId: "extra-1",
      fileName: "cover.jpg",
      mimeType: "image/jpeg",
      width: 1280,
      height: 720,
      durationSeconds: null,
      thumbnailPath: null,
      faststartOk: null,
      byteSize: 2048,
      assetPath: "/staging/cover.jpg",
      kind: "image",
    };
    const audioInclusion = createSourceInclusion(makeNode({ kind: "audio" }));
    expect(pickPrimaryVisualAssetPath([audioInclusion], [extraCover])).toBe("/staging/cover.jpg");
  });
});
