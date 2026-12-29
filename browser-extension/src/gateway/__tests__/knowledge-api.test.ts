import { describe, expect, it } from "vitest";

import { buildCaptureRequestBody } from "../knowledge-api";

describe("buildCaptureRequestBody", () => {
  it("builds structured webpage capture payloads with sections, sectionId, and tags", () => {
    const body = buildCaptureRequestBody({
      kind: "webpage",
      spaceId: "space-1",
      sectionId: "sec-2",
      title: "Designing Local-First Tools",
      tags: ["design", "  local-first ", ""],
      url: "https://www.example.com/posts/local-first",
      canonicalUrl: "https://example.com/posts/local-first",
      pageTitle: "Designing Local-First Tools",
      description: "Notes on local-first software.",
      contentPreview: "Intro text",
      sections: [{ heading: "Overview", text: "Local-first software keeps data on device." }],
    });

    expect(body).toEqual({
      spaceId: "space-1",
      sectionId: "sec-2",
      title: "Designing Local-First Tools",
      tags: ["design", "local-first"],
      deduplicate: true,
      content: {
        type: "webpage",
        url: "https://www.example.com/posts/local-first",
        canonicalUrl: "https://example.com/posts/local-first",
        pageTitle: "Designing Local-First Tools",
        siteName: "example.com",
        description: "Notes on local-first software.",
        contentPreview: "Intro text",
        sections: [{ heading: "Overview", text: "Local-first software keeps data on device." }],
      },
    });
  });

  it("builds highlight selection, markdown note, and image capture payloads", () => {
    expect(
      buildCaptureRequestBody({
        kind: "selection",
        text: "Key sentence",
        sourceUrl: "https://juejin.cn/post/1",
        sourceTitle: "Article",
        note: "My commentary",
      }),
    ).toEqual({
      deduplicate: true,
      content: {
        type: "selection",
        text: "Key sentence",
        sourceUrl: "https://juejin.cn/post/1",
        sourceTitle: "Article",
        note: "My commentary",
      },
    });

    expect(
      buildCaptureRequestBody({
        kind: "note",
        title: "Quick thought",
        text: "- bullet",
      }),
    ).toEqual({
      title: "Quick thought",
      deduplicate: true,
      content: { type: "note", text: "- bullet", markdown: true },
    });

    expect(
      buildCaptureRequestBody({
        kind: "image",
        imageUrl: "https://cdn.example.com/chart.png",
        fileName: "chart.png",
      }),
    ).toEqual({
      deduplicate: true,
      content: { type: "image", imageUrl: "https://cdn.example.com/chart.png", fileName: "chart.png" },
    });
  });
});
