import { describe, expect, it } from "vitest";

import type {
  SpaceAudioPayload,
  SpaceFilePayload,
  SpaceImagePayload,
  SpaceVideoPayload,
  SpaceWebsitePayload,
} from "../../../model/nodes/node-payload";
import { createSpaceTextPayload } from "../../../model/tiptap-content";
import { createSpaceNode } from "../../core/node";
import {
  CANVAS_PASSIVE_IMAGE_MAX_ZOOM,
  isCanvasRenderedPassiveNode,
  requiresDomContent,
} from "../scene/content-dom-policy";
import { projectCanvasScene } from "../scene/scene-projection";

function imagePayload(overrides: Partial<SpaceImagePayload> = {}): SpaceImagePayload {
  return {
    kind: "image",
    title: "Poster",
    assetPath: "assets/poster.png",
    previewPath: "previews/poster.webp",
    fileName: "poster.png",
    mimeType: "image/png",
    byteSize: 1024,
    sourceRevision: "rev-1",
    ...overrides,
  };
}

function projectSingle(node: ReturnType<typeof createSpaceNode>) {
  return projectCanvasScene({
    nodes: [node],
    relations: [],
    document: {
      version: 1,
      viewport: { x: 0, y: 0, zoom: 1 },
      nodes: [
        {
          nodeId: node.id,
          frame: { x: 0, y: 0, width: 300, height: 400, rotation: 0 },
          sizingMode: "frame",
          zIndex: 0,
        },
      ],
    },
  }).nodes[0]!;
}

describe("content-dom-policy", () => {
  it("renders passive identity-edited images on canvas up to 125% zoom", () => {
    const passiveImage = projectSingle(createSpaceNode(imagePayload(), { x: 0, y: 0 }, "img-1"));
    expect(isCanvasRenderedPassiveNode(passiveImage)).toBe(true);
    expect(requiresDomContent(passiveImage, 1, new Set())).toBe(false);
    expect(requiresDomContent(passiveImage, CANVAS_PASSIVE_IMAGE_MAX_ZOOM, new Set())).toBe(false);
    expect(requiresDomContent(passiveImage, CANVAS_PASSIVE_IMAGE_MAX_ZOOM + 0.05, new Set())).toBe(true);
    expect(requiresDomContent(passiveImage, 1, new Set(["img-1"]))).toBe(true);
    expect(isCanvasRenderedPassiveNode(passiveImage, new Set(["img-1"]))).toBe(false);
    expect(requiresDomContent(passiveImage, 1, new Set(), new Set(["img-1"]))).toBe(true);
  });

  it("renders passive Tier 1 video, file covers, and generic website hero cards on canvas", () => {
    const video: SpaceVideoPayload = {
      kind: "video",
      title: "Clip",
      assetPath: "assets/clip.mp4",
      previewPath: "previews/clip.webp",
      fileName: "clip.mp4",
      sourceRevision: "rev-1",
    };
    expect(isCanvasRenderedPassiveNode(projectSingle(createSpaceNode(video, { x: 0, y: 0 }, "vid-1")))).toBe(
      true,
    );

    const pdfFile: SpaceFilePayload = {
      kind: "file",
      title: "Spec.pdf",
      assetPath: "assets/spec.pdf",
      previewPath: "previews/spec.png",
      fileName: "spec.pdf",
      sourceRevision: "rev-1",
    };
    expect(
      isCanvasRenderedPassiveNode(projectSingle(createSpaceNode(pdfFile, { x: 0, y: 0 }, "file-1"))),
    ).toBe(true);

    const website: SpaceWebsitePayload = {
      kind: "website",
      title: "Knovum",
      url: "https://knovum.dev",
      previewImagePath: "previews/hero.webp",
      metadataState: "ready",
    };
    expect(
      isCanvasRenderedPassiveNode(projectSingle(createSpaceNode(website, { x: 0, y: 0 }, "web-1"))),
    ).toBe(true);
  });

  it("keeps bespoke audio, X/Twitter, and GitHub cards in DOM so their layout never swaps", () => {
    const audio: SpaceAudioPayload = {
      kind: "audio",
      title: "Podcast",
      assetPath: "assets/pod.mp3",
      fileName: "pod.mp3",
      sourceRevision: "rev-1",
    };
    expect(isCanvasRenderedPassiveNode(projectSingle(createSpaceNode(audio, { x: 0, y: 0 }, "aud-1")))).toBe(
      false,
    );

    const tweet: SpaceWebsitePayload = {
      kind: "website",
      title: "Post",
      url: "https://x.com/knovum/status/123",
      previewImagePath: "previews/tweet.webp",
      metadataState: "ready",
    };
    expect(isCanvasRenderedPassiveNode(projectSingle(createSpaceNode(tweet, { x: 0, y: 0 }, "x-1")))).toBe(
      false,
    );

    const repo: SpaceWebsitePayload = {
      kind: "website",
      title: "madebyzan/knovum",
      url: "https://github.com/madebyzan/knovum",
      previewImagePath: "previews/repo.webp",
      metadataState: "ready",
    };
    expect(isCanvasRenderedPassiveNode(projectSingle(createSpaceNode(repo, { x: 0, y: 0 }, "gh-1")))).toBe(
      false,
    );
  });

  it("requires DOM when image has edits, comments, work, or is a rich text/archive node", () => {
    const cropped = projectSingle(
      createSpaceNode(
        imagePayload({
          edit: {
            crop: { x: 0.1, y: 0, width: 0.8, height: 1 },
            rotation: 0,
            flipHorizontal: false,
            flipVertical: false,
          },
        }),
        { x: 0, y: 0 },
        "cropped",
      ),
    );
    expect(isCanvasRenderedPassiveNode(cropped)).toBe(false);
    expect(requiresDomContent(cropped, 1, new Set())).toBe(true);

    const commented = projectSingle(
      createSpaceNode(
        imagePayload({
          comments: [
            {
              id: "c1",
              text: "Note",
              createdAt: 1,
              updatedAt: 1,
              mark: { kind: "point", x: 0.5, y: 0.5 },
            },
          ],
        }),
        { x: 0, y: 0 },
        "commented",
      ),
    );
    expect(isCanvasRenderedPassiveNode(commented)).toBe(false);

    const textNode = projectSingle(createSpaceNode(createSpaceTextPayload("Hello"), { x: 0, y: 0 }, "text-1"));
    expect(isCanvasRenderedPassiveNode(textNode)).toBe(false);
    expect(requiresDomContent(textNode, 1, new Set())).toBe(true);
  });
});
