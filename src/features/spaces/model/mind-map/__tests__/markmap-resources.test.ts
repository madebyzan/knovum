import type { Primitive } from "@markmap/core";
import { renderTreeAsync } from "@markmap/render";
import { describe, expect, it } from "vitest";

import {
  createKnovumMarkmapPlugins,
  sanitizeKnovumImageUrl,
  sanitizeKnovumLinkUrl,
} from "../markmap-content-plugins";
import { buildParsedMarkmapDocument, extractMarkmapBranchBodyMarkdown } from "../markmap-document";
import { resolveKnovumMarkmapLayout, resolveKnovumMarkmapTheme } from "../markmap-theme";

const RICH_MARKDOWN = [
  "![Cover](asset://localhost/%2Ftmp%2Fcover.png)",
  "",
  "Executive intro before first heading.",
  "",
  "## Media Assets",
  "",
  "![Demo Video](asset://localhost/%2Ftmp%2Fdemo.mp4)",
  "",
  "![Voice Memo](asset://localhost/%2Ftmp%2Fmemo.mp3)",
  "",
  ':::gallery{layout="compare"}',
  "![Before](asset://localhost/%2Ftmp%2Fbefore.png)",
  "![After](asset://localhost/%2Ftmp%2Fafter.png)",
  ":::",
  "",
  "## Architecture [[Design Doc|Specs]]",
  "",
  "```mermaid",
  "graph LR",
  "  A --> B",
  "```",
  "",
  "| Layer | Role |",
  "| --- | --- |",
  "| L0 | Model |",
  "",
  "<details><summary>Notes</summary>",
  "",
  "Hidden details.",
  "",
  "</details>",
].join("\n");

describe("markmap rich resources & media plugins", () => {
  it("extracts full heading bodies without child lists and promotes images, galleries, video, audio, and rich cues", () => {
    const parsed = buildParsedMarkmapDocument("Rich Report", RICH_MARKDOWN);
    const rootEntry = parsed.indexById.get(parsed.root.id);
    expect(rootEntry?.hasInspectorContent).toBe(true);
    expect(extractMarkmapBranchBodyMarkdown(parsed, parsed.root.id)).toContain(
      "Executive intro before first heading.",
    );
    expect(extractMarkmapBranchBodyMarkdown(parsed, parsed.root.id)).not.toContain("## Media Assets");

    const mediaHeading = parsed.root.children.find((child) => child.type === "heading")!;
    expect(mediaHeading.children.map((child) => child.data.knovumMediaKind)).toEqual([
      "video",
      "audio",
      "gallery",
    ]);
    const galleryChild = mediaHeading.children[2]!;
    expect(parsed.indexById.get(galleryChild.id)).toMatchObject({
      isMediaNode: true,
      hasInspectorContent: true,
      nearestHeadingIndex: 0,
    });
    expect(extractMarkmapBranchBodyMarkdown(parsed, galleryChild.id)).toContain(
      ':::gallery{layout="compare"}',
    );

    const archHeading = parsed.root.children.filter((child) => child.type === "heading")[1]!;
    expect(parsed.indexById.get(archHeading.id)?.label).toBe("Architecture Specs");
    expect(archHeading.data.knovumResources).toEqual(["mermaid", "table", "toggle"]);
    const archBody = extractMarkmapBranchBodyMarkdown(parsed, archHeading.id);
    expect(archBody).toContain("```mermaid");
    expect(archBody).toContain("| Layer | Role |");
    expect(archBody).toContain("<details>");
  });

  it("supports Tauri asset:// images, knovum-node:// links, and vector media pills in Markmap plugins", async () => {
    expect(sanitizeKnovumImageUrl("asset://localhost/%2Ftmp%2Ffox.png")).toBe(
      "asset://localhost/%2Ftmp%2Ffox.png",
    );
    expect(sanitizeKnovumImageUrl("javascript:alert(1)")).toBeUndefined();
    expect(sanitizeKnovumLinkUrl("knovum-node://node-123")).toBe("knovum-node://node-123");

    const parsed = buildParsedMarkmapDocument(
      "Media Map",
      [
        "## Assets",
        "",
        "![Fox](asset://localhost/%2Ftmp%2Ffox.png)",
        "",
        "![Clip](asset://localhost/%2Ftmp%2Fclip.mp4)",
        "",
        "![Podcast](asset://localhost/%2Ftmp%2Fpodcast.mp3)",
        "",
        "[Quarterly Report](asset://localhost/%2Ftmp%2Fq3.pdf)",
      ].join("\n"),
    );
    const plugins = createKnovumMarkmapPlugins({
      loadSize: async () => ({ width: 320, height: 180 }),
    });
    const result = await renderTreeAsync(parsed.root, {
      plugins: [...plugins],
      measurer: { measure: (text, font) => text.length * font.size * 0.55 },
      theme: resolveKnovumMarkmapTheme("minimal"),
      layout: resolveKnovumMarkmapLayout("two-sided"),
    });
    expect(result.layout.nodes).toHaveLength(parsed.totalNodeCount);
    const imageSources: string[] = [];
    const collectImages = (list: readonly Primitive[]) => {
      for (const item of list) {
        if (item.kind === "image") imageSources.push(item.src);
        else if (item.kind === "group") collectImages(item.children);
      }
    };
    collectImages(result.primitives);
    // Only the true raster image emits an ImagePrimitive; video/audio/file render as crisp vector pills.
    expect(imageSources).toEqual(["asset://localhost/%2Ftmp%2Ffox.png"]);
  });
});
