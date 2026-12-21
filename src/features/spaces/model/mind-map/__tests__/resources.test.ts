import type { Primitive } from "@markmap/core";
import { renderTreeAsync } from "@markmap/render";
import { describe, expect, it } from "vitest";

import {
  createMindMapContentPlugins,
  sanitizeMindMapImageUrl,
  sanitizeMindMapLinkUrl,
} from "../content-plugins";
import { buildParsedMindMapDocument, extractMindMapBranchBodyMarkdown } from "../document";
import { resolveMindMapLayout, resolveMindMapTheme } from "../theme";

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
  "![Before | Original](asset://localhost/%2Ftmp%2Fbefore.png)",
  "![After | Refined](asset://localhost/%2Ftmp%2Fafter.png)",
  ":::",
  "",
  ':::split{side="left" ratio="46"}',
  "![Split Visual](asset://localhost/%2Ftmp%2Fsplit.png)",
  "",
  "### Inner Split Heading",
  "",
  "Rich editorial prose beside the image.",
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

describe("mind-map rich resources & media plugins", () => {
  it("keeps :::split directives intact even with internal headings and promotes all media & rich cues", () => {
    const parsed = buildParsedMindMapDocument("Rich Report", RICH_MARKDOWN);
    const rootEntry = parsed.indexById.get(parsed.root.id);
    expect(rootEntry?.hasInspectorContent).toBe(true);
    expect(extractMindMapBranchBodyMarkdown(parsed, parsed.root.id)).toContain(
      "Executive intro before first heading.",
    );
    expect(extractMindMapBranchBodyMarkdown(parsed, parsed.root.id)).not.toContain("## Media Assets");

    const headings = parsed.root.children.filter((child) => child.type === "heading");
    expect(headings).toHaveLength(2);

    const mediaHeading = headings[0]!;
    expect(mediaHeading.children.map((child) => child.data.knovumMediaKind)).toEqual([
      "video",
      "audio",
      "gallery",
      "image",
    ]);
    const galleryChild = mediaHeading.children[2]!;
    expect(parsed.indexById.get(galleryChild.id)).toMatchObject({
      label: "Before",
      isMediaNode: true,
      hasInspectorContent: true,
      nearestHeadingIndex: 0,
    });
    expect(extractMindMapBranchBodyMarkdown(parsed, galleryChild.id)).toContain(
      ':::gallery{layout="compare"}',
    );
    const splitChild = mediaHeading.children[3]!;
    expect(extractMindMapBranchBodyMarkdown(parsed, splitChild.id)).toContain("### Inner Split Heading");

    const archHeading = headings[1]!;
    expect(parsed.indexById.get(archHeading.id)?.label).toBe("Architecture Specs");
    expect(archHeading.data.knovumResources).toEqual(["mermaid", "table", "toggle"]);
    const archBody = extractMindMapBranchBodyMarkdown(parsed, archHeading.id);
    expect(archBody).toContain("```mermaid");
    expect(archBody).toContain("| Layer | Role |");
    expect(archBody).toContain("<details>");
  });

  it("supports Tauri asset:// images, knovum-node:// links, and vector media pills in Mind Map plugins", async () => {
    expect(sanitizeMindMapImageUrl("asset://localhost/%2Ftmp%2Ffox.png")).toBe(
      "asset://localhost/%2Ftmp%2Ffox.png",
    );
    expect(sanitizeMindMapImageUrl("javascript:alert(1)")).toBeUndefined();
    expect(sanitizeMindMapLinkUrl("knovum-node://node-123")).toBe("knovum-node://node-123");

    const parsed = buildParsedMindMapDocument(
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
    const plugins = createMindMapContentPlugins({
      loadSize: async () => ({ width: 320, height: 180 }),
    });
    const result = await renderTreeAsync(parsed.root, {
      plugins: [...plugins],
      measurer: { measure: (text, font) => text.length * font.size * 0.55 },
      theme: resolveMindMapTheme("minimal"),
      layout: resolveMindMapLayout("two-sided"),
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
