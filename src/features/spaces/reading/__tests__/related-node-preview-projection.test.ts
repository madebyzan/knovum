import { describe, expect, it } from "vitest";

import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import type { SpaceNodePayload } from "../../model/nodes/node-payload";
import {
  estimateRelatedPreviewHeight,
  projectRelatedNodePreview,
} from "../presentation/related-node-preview-projection";

function nodeFor<T extends SpaceNodePayload>(id: string, data: T): SpaceCanvasNode<T> {
  return {
    id,
    type: data.kind,
    data,
    initialPosition: { x: 0, y: 0 },
  };
}

describe("projectRelatedNodePreview", () => {
  it("preserves full portrait image proportions down to 9:16 and flags cropTop only when clamped", () => {
    const portrait = nodeFor("img-portrait", {
      kind: "image",
      title: "Studio portrait",
      assetPath: "/assets/portrait.jpg",
      fileName: "portrait.jpg",
      intrinsicWidth: 1024,
      intrinsicHeight: 1792,
    });
    const preview = projectRelatedNodePreview(portrait, undefined, { thumbnail: "asset://portrait" });

    expect(preview.variant).toBe("image");
    expect(preview.aspectRatio).toBeCloseTo(1024 / 1792, 4);
    expect(preview.cropTop).toBe(false);

    const tallScreenshot = nodeFor("img-tall", {
      kind: "image",
      title: "Long webpage capture",
      assetPath: "/assets/long.png",
      fileName: "long.png",
      intrinsicWidth: 400,
      intrinsicHeight: 2000,
    });
    const tallPreview = projectRelatedNodePreview(tallScreenshot, undefined, {
      thumbnail: "asset://long",
    });

    expect(tallPreview.aspectRatio).toBe(0.56);
    expect(tallPreview.cropTop).toBe(true);
  });

  it("accounts for imageEdit crop and rotation when calculating aspect ratio", () => {
    const rotated = nodeFor("img-rotated", {
      kind: "image",
      title: "Rotated shot",
      assetPath: "/assets/shot.jpg",
      fileName: "shot.jpg",
      intrinsicWidth: 1600,
      intrinsicHeight: 900,
      imageEdit: {
        version: 1,
        crop: { x: 0, y: 0, width: 1, height: 1 },
        rotation: 90,
        flipHorizontal: false,
        flipVertical: false,
        adjustments: {
          exposure: 0,
          contrast: 0,
          highlights: 0,
          shadows: 0,
          whites: 0,
          blacks: 0,
          saturation: 0,
          warmth: 0,
          sharpness: 0,
          vignette: 0,
          vibrance: 0,
          tint: 0,
          clarity: 0,
          grain: 0,
          softLight: 0,
          glow: 0,
        },
      },
    });
    const preview = projectRelatedNodePreview(rotated, undefined, { thumbnail: "asset://rotated" });

    expect(preview.aspectRatio).toBeCloseTo(900 / 1600, 3);
    expect(preview.cropTop).toBe(false);
  });

  it("uses true vertical or landscape proportions for videos instead of forcing 16:10", () => {
    const verticalVideo = nodeFor("vid-vertical", {
      kind: "video",
      title: "Vertical reel",
      assetPath: "/assets/reel.mp4",
      fileName: "reel.mp4",
      intrinsicWidth: 1080,
      intrinsicHeight: 1920,
      durationSeconds: 79,
    });
    const preview = projectRelatedNodePreview(verticalVideo, undefined, { thumbnail: "asset://reel" });

    expect(preview.variant).toBe("video");
    expect(preview.aspectRatio).toBeCloseTo(1080 / 1920, 4);
    expect(preview.cropTop).toBe(false);
    expect(preview.durationLabel).toBe("1:19");

    const unknownSizeVideo = nodeFor("vid-fallback", {
      kind: "video",
      title: "Clip without dimensions",
      assetPath: "/assets/clip.mp4",
      fileName: "clip.mp4",
    });
    const fallbackPreview = projectRelatedNodePreview(unknownSizeVideo, undefined, {
      thumbnail: "asset://clip",
    });
    expect(fallbackPreview.aspectRatio).toBeCloseTo(16 / 10, 4);
  });

  it("projects PDF and slide files with cover thumbnails into file-cover with format and page metadata", () => {
    const pdf = nodeFor("pdf-1", {
      kind: "file",
      title: "AI Video Processing Pipeline",
      assetPath: "/assets/deck.pdf",
      fileName: "deck.pdf",
      previewPath: "/assets/deck-cover.png",
      intrinsicWidth: 1600,
      intrinsicHeight: 900,
      documentCoverage: {
        schemaVersion: 1,
        parser: "pdf-inspector",
        sourceRevision: "rev-1",
        pageCount: 24,
        pagesRequiringRecognition: [],
        pagesWithExtractedText: [1],
        pagesWithoutExtractableContent: [],
        resources: [],
        occurrences: [],
        warnings: [],
      },
    });
    const preview = projectRelatedNodePreview(pdf, "Pipeline overview", {
      thumbnail: "asset://deck-cover",
    });

    expect(preview.variant).toBe("file-cover");
    expect(preview.aspectRatio).toBeCloseTo(1600 / 900, 4);
    expect(preview.cropTop).toBe(true);
    expect(preview.formatLabel).toBe("PDF");
    expect(preview.metaBadge).toBe("24p");
    expect(preview.excerpt).toBeUndefined();
  });

  it("keeps websites on the website variant with 1.91:1 OG framing and text-only excerpts when no cover exists", () => {
    const withCover = nodeFor("web-1", {
      kind: "website",
      title: "GitHub - madebyzan/knovum",
      url: "https://github.com/madebyzan/knovum",
      siteName: "GitHub",
      description: "Local-first AI knowledge workspace.",
    });
    const coverPreview = projectRelatedNodePreview(withCover, undefined, {
      thumbnail: "asset://og",
      favicon: "asset://fav",
    });

    expect(coverPreview.variant).toBe("website");
    expect(coverPreview.aspectRatio).toBe(1.91);
    expect(coverPreview.domainLabel).toBe("github.com");
    expect(coverPreview.favicon).toBe("asset://fav");
    expect(coverPreview.excerpt).toBeUndefined();

    const textOnly = nodeFor("web-2", {
      kind: "website",
      title: "Track Awesome List Updates Daily",
      url: "https://www.trackawesomelist.com/",
      description: "Track Awesome List Updates Daily: discover new open-source repositories every morning.",
    });
    const textPreview = projectRelatedNodePreview(textOnly, undefined, { favicon: "asset://fav2" });

    expect(textPreview.variant).toBe("website");
    expect(textPreview.thumbnail).toBeUndefined();
    expect(textPreview.domainLabel).toBe("trackawesomelist.com");
    expect(textPreview.excerpt).toBe("discover new open-source repositories every morning.");
  });

  it("projects audio nodes with duration and transcript or summary excerpt", () => {
    const audio = nodeFor("aud-1", {
      kind: "audio",
      title: "Audio 2026-11-08T12-09-43",
      assetPath: "/assets/note.m4a",
      fileName: "note.m4a",
      durationSeconds: 32,
      previewText: "今天和大家分享一些关于技术和生活的想法。",
    });
    const preview = projectRelatedNodePreview(audio, undefined, {});

    expect(preview.variant).toBe("audio");
    expect(preview.durationLabel).toBe("0:32");
    expect(preview.excerpt).toBe("今天和大家分享一些关于技术和生活的想法。");
  });

  it("strips markdown syntax, deduplicates title prefixes, and preserves code snippets", () => {
    const markdown = nodeFor("md-1", {
      kind: "markdown",
      title: "中国股市研究",
      text: "# 中国股市研究\n\n**本文**从[市场结构](https://example.com)与制度演变角度梳理研究路径。",
    });
    const mdPreview = projectRelatedNodePreview(markdown, undefined, {});

    expect(mdPreview.variant).toBe("document");
    expect(mdPreview.excerpt).toBe("本文从市场结构与制度演变角度梳理研究路径。");
    expect(mdPreview.isCodeExcerpt).toBe(false);

    const code = nodeFor("code-1", {
      kind: "code",
      title: "router.ts",
      assetPath: "/assets/router.ts",
      fileName: "router.ts",
      previewLanguage: "TypeScript",
      previewText: "export function resolveRoute(path: string) {\n  return path.trim();\n}",
    });
    const codePreview = projectRelatedNodePreview(code, undefined, {});

    expect(codePreview.formatLabel).toBe("TypeScript");
    expect(codePreview.isCodeExcerpt).toBe(true);
    expect(codePreview.excerpt).toContain("export function resolveRoute");
  });

  it("estimates proportional heights across visual and editorial variants", () => {
    const portrait = projectRelatedNodePreview(
      nodeFor("img-1", {
        kind: "image",
        title: "Portrait",
        assetPath: "/a.jpg",
        fileName: "a.jpg",
        intrinsicWidth: 1000,
        intrinsicHeight: 1600,
      }),
      undefined,
      { thumbnail: "asset://a" },
    );
    const plainDoc = projectRelatedNodePreview(
      nodeFor("note-1", {
        kind: "note",
        title: "Short note",
        tiptapContent: { type: "doc", content: [] },
        plainText: "",
      }),
      undefined,
      {},
    );

    expect(estimateRelatedPreviewHeight(portrait, 156)).toBe(250);
    expect(estimateRelatedPreviewHeight(plainDoc, 156)).toBe(58);
  });
});
