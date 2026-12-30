import { describe, expect, it } from "vitest";

import { validatePlatformDraft } from "../destinations/validation";
import { applyGeneratedTextToDraft, applyStreamingPreviewToDraft } from "../draft-generation-apply";
import {
  compileDraftAssets,
  mergeStagedLocalMediaIntoDraft,
  removeAssetFromDraft,
  reorderDraftAssetOrder,
} from "../draft-media";
import { buildDispatchPayload, buildValidationPayload } from "../draft-payload";
import { createInitialPlatformDraft, syncDraftContentFromSources } from "../draft-state";
import { createSourceInclusion } from "../source-inclusion";

describe("publish draft state invariants", () => {
  it("ignores partial streaming delimiter prefixes and enforces per-platform tag caps", () => {
    const redditDraft = createInitialPlatformDraft("reddit", []);
    redditDraft.bodyMarkdown = "Original body";
    applyStreamingPreviewToDraft(redditDraft, "===TIT");
    expect(redditDraft.bodyMarkdown).toBe("Original body");
    applyGeneratedTextToDraft(redditDraft, "===BODY===\nNew body\n===TAGS===\na, b, c");
    expect(redditDraft.tags).toEqual([]);

    const igDraft = createInitialPlatformDraft("instagram", []);
    const manyTags = Array.from({ length: 35 }, (_, i) => `t${i + 1}`).join(", ");
    applyGeneratedTextToDraft(igDraft, `===BODY===\nHi\n===TAGS===\n${manyTags}`);
    expect(igDraft.tags).toHaveLength(30);
  });

  it("clears stale coverAssetId on removal and skips HTML rendering in validation payload", () => {
    const draft = createInitialPlatformDraft("wechat_official", []);
    draft.bodyMarkdown = "## Section\n\nBody text.";
    draft.extraMediaAssets = [
      {
        assetId: "asset-cover",
        fileName: "cover.png",
        mimeType: "image/png",
        width: 800,
        height: 600,
        durationSeconds: null,
        thumbnailPath: null,
        byteSize: 1024,
        assetPath: "/tmp/cover.png",
        kind: "image",
        faststartOk: null,
      },
    ];
    draft.coverAssetId = "asset-cover";
    removeAssetFromDraft(draft, "asset-cover");
    expect(draft.coverAssetId).toBeNull();

    const opts = { includeCitations: false, citationsHeading: "References" };
    const validation = buildValidationPayload(draft, [], opts);
    expect(validation.coverAssetId).toBeNull();
    expect(validation.bodyHtml).toBe("");

    const dispatch = buildDispatchPayload(draft, [], opts);
    expect(dispatch.bodyHtml).toContain("Section");
  });

  it("omits empty source headings when text toggles are off and preserves metadata on source sync", () => {
    const srcA = createSourceInclusion({
      nodeId: "n1",
      spaceId: "s1",
      kind: "note",
      title: "Note A",
      ownText: "Alpha body",
      quotedExcerpts: ["Quoted line"],
      citations: [],
      assets: [],
      linkedNodes: [],
      isPrivateSource: false,
    });
    const srcB = createSourceInclusion({
      nodeId: "n2",
      spaceId: "s1",
      kind: "file",
      title: "Deck B.pptx",
      ownText: "",
      quotedExcerpts: ["Slide summary"],
      citations: [],
      assets: [],
      linkedNodes: [],
      isPrivateSource: true,
    });

    const draft = createInitialPlatformDraft("wechat_official", [srcA, srcB]);
    draft.tags = ["finance"];
    draft.scheduledAt = 1_800_000_000_000;

    // Turning off Deck B's quotes removes both its text AND its heading (no orphaned `## Deck B.pptx`),
    // while keeping the user's tags and schedule intact.
    srcB.includeQuotes = false;
    syncDraftContentFromSources(draft, [srcA, srcB]);
    expect(draft.bodyMarkdown).toContain("Alpha body");
    expect(draft.bodyMarkdown).not.toContain("Deck B.pptx");
    expect(draft.tags).toEqual(["finance"]);
    expect(draft.scheduledAt).toBe(1_800_000_000_000);
  });

  it("enforces per-platform PlatformMediaMode rules across article, dual-mode, and video platforms", () => {
    const mediaSource = createSourceInclusion({
      nodeId: "n-media",
      spaceId: "s1",
      kind: "note",
      title: "Demo",
      ownText: "Body",
      quotedExcerpts: [],
      citations: [],
      assets: [
        {
          assetId: "vid-1",
          nodeId: "n-media",
          fileName: "demo.mp4",
          mimeType: "video/mp4",
          width: 1920,
          height: 1080,
          durationSeconds: 120,
          thumbnailPath: null,
          byteSize: 1024,
          assetPath: "/tmp/demo.mp4",
          kind: "video",
        },
        {
          assetId: "img-1",
          nodeId: "n-media",
          fileName: "cover.png",
          mimeType: "image/png",
          width: 1200,
          height: 1600,
          durationSeconds: null,
          thumbnailPath: null,
          byteSize: 1024,
          assetPath: "/tmp/cover.png",
          kind: "image",
        },
        {
          assetId: "img-2",
          nodeId: "n-media",
          fileName: "extra.png",
          mimeType: "image/png",
          width: 1200,
          height: 1600,
          durationSeconds: null,
          thumbnailPath: null,
          byteSize: 1024,
          assetPath: "/tmp/extra.png",
          kind: "image",
        },
      ],
      linkedNodes: [],
      isPrivateSource: false,
    });

    // Long articles (WeChat) filter out videos completely.
    const wechatDraft = createInitialPlatformDraft("wechat_official", [mediaSource]);
    expect(compileDraftAssets(wechatDraft, [mediaSource]).map((a) => a.assetId)).toEqual(["img-1", "img-2"]);

    // Xiaohongshu with a video allows ONLY 1 video + 1 cover (never mixed 18-image gallery).
    const xhsDraft = createInitialPlatformDraft("xiaohongshu", [mediaSource]);
    expect(compileDraftAssets(xhsDraft, [mediaSource]).map((a) => a.assetId)).toEqual(["vid-1", "img-1"]);
    // Removing the video seamlessly switches Xiaohongshu back to full image-note mode.
    removeAssetFromDraft(xhsDraft, "vid-1");
    expect(compileDraftAssets(xhsDraft, [mediaSource]).map((a) => a.assetId)).toEqual(["img-1", "img-2"]);

    // X / LinkedIn / Reddit never mix video + images in the same post.
    const xDraft = createInitialPlatformDraft("x", [mediaSource]);
    expect(compileDraftAssets(xDraft, [mediaSource]).map((a) => a.assetId)).toEqual(["vid-1"]);

    // Bilibili requires video; 1 video + 1 cover must NOT falsely trigger too-many-images.
    const biliDraft = createInitialPlatformDraft("bilibili", [mediaSource]);
    const biliAssets = compileDraftAssets(biliDraft, [mediaSource]);
    expect(biliAssets.map((a) => a.assetId)).toEqual(["vid-1", "img-1"]);
    const biliPayload = buildValidationPayload(biliDraft, [mediaSource], {
      includeCitations: false,
      citationsHeading: "Refs",
    });
    expect(validatePlatformDraft("bilibili", biliPayload, biliAssets).map((i) => i.code)).not.toContain(
      "too-many-images",
    );
    expect(validatePlatformDraft("bilibili", biliPayload, []).map((i) => i.code)).toContain("video-required");

    // YouTube requires a video and never defaults coverAssetId to the video asset.
    const ytDraft = createInitialPlatformDraft("youtube", [mediaSource]);
    const ytAssets = compileDraftAssets(ytDraft, [mediaSource]);
    const ytPayload = buildValidationPayload(ytDraft, [mediaSource], {
      includeCitations: false,
      citationsHeading: "Refs",
    });
    expect(ytPayload.coverAssetId).toBe("img-1");
    expect(validatePlatformDraft("youtube", ytPayload, []).map((i) => i.code)).toContain("video-required");

    // Replacing cover or video on video platforms prioritizes the newly picked asset cleanly.
    const customCover = {
      assetId: "local-cover",
      fileName: "new-cover.jpg",
      mimeType: "image/jpeg",
      width: 1280,
      height: 720,
      durationSeconds: null,
      thumbnailPath: null,
      byteSize: 2048,
      assetPath: "/tmp/new-cover.jpg",
      kind: "image" as const,
      faststartOk: null,
    };
    mergeStagedLocalMediaIntoDraft(ytDraft, [mediaSource], [customCover]);
    expect(compileDraftAssets(ytDraft, [mediaSource]).map((a) => a.assetId)).toEqual([
      "vid-1",
      "local-cover",
    ]);
    expect(ytDraft.coverAssetId).toBe("local-cover");

    const replacementVideo = {
      ...ytAssets[0]!,
      assetId: "local-vid-2",
      fileName: "v2.mp4",
    };
    mergeStagedLocalMediaIntoDraft(ytDraft, [mediaSource], [replacementVideo]);
    expect(compileDraftAssets(ytDraft, [mediaSource]).map((a) => a.assetId)).toEqual([
      "local-vid-2",
      "local-cover",
    ]);
    // Deleting the replacement video does not resurrect the replaced source video.
    removeAssetFromDraft(ytDraft, "local-vid-2");
    expect(compileDraftAssets(ytDraft, [mediaSource]).map((a) => a.assetId)).toEqual(["local-cover"]);

    // Reordering images updates coverAssetId, and titleless platforms (X) keep title empty.
    reorderDraftAssetOrder(wechatDraft, [mediaSource], "img-2", "img-1");
    expect(wechatDraft.coverAssetId).toBe("img-2");
    expect(xDraft.title).toBe("");
  });
});
