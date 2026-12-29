import { describe, expect, it } from "vitest";

import { getPlatformSpec } from "../destinations/catalog";
import { findMissingHashtags } from "../destinations/destination-spec";
import { buildPlatformPromptGuide } from "../destinations/prompt-guide";
import { validatePlatformDraft } from "../destinations/validation";
import { applyGeneratedTextToDraft, switchXDraftPostFormat } from "../draft-generation-apply";
import { compileDraftAssets, mergeStagedLocalMediaIntoDraft } from "../draft-media";
import { buildValidationPayload } from "../draft-payload";
import { createInitialPlatformDraft, syncDraftContentFromSources } from "../draft-state";
import { isSelfNamedPlatformMark, resolveMediaStageCopy } from "../publish-labels";
import { createSourceInclusion } from "../source-inclusion";

describe("X orthogonal tier vs format controls and platform copy", () => {
  it("keeps account tier (standard/premium) strictly separate from post format (single/thread)", () => {
    const xDraft = createInitialPlatformDraft("x", []);
    expect(xDraft.xAccountTier).toBe("standard");
    expect(xDraft.xPostFormat).toBe("single");
    expect(xDraft.threadItems).toEqual([]);
    expect(buildPlatformPromptGuide(getPlatformSpec("x"), { tier: "standard", format: "single" })).toContain(
      "do NOT split into a thread",
    );

    applyGeneratedTextToDraft(
      xDraft,
      "===BODY===\nSingle crisp post\n===THREAD===\nIgnored split\n---TWEET---\nSecond\n===TAGS===\nAI, Robotics",
    );
    expect(xDraft.bodyMarkdown).toBe("Single crisp post");
    expect(xDraft.threadItems).toEqual([]);

    // Switching format to thread does NOT alter account tier.
    switchXDraftPostFormat(xDraft, "thread");
    expect(xDraft.xAccountTier).toBe("standard");
    expect(xDraft.xPostFormat).toBe("thread");
    expect(buildPlatformPromptGuide(getPlatformSpec("x"), { tier: "standard", format: "thread" })).toContain(
      "populate ===THREAD===",
    );

    applyGeneratedTextToDraft(
      xDraft,
      "===BODY===\nSummary\n===THREAD===\nFirst post\n---\nStill first\n---TWEET---\nSecond **bold** post\n===TAGS===\nAI, Robotics",
    );
    expect(xDraft.threadItems.map((s) => s.text)).toEqual(["First post\n\nStill first", "Second bold post"]);
    expect(xDraft.bodyMarkdown).toBe("First post\n\nStill first\n\nSecond bold post");

    // Hashtags count against tweet #1's 280-char budget in standard tier, without duplicating inline tags.
    expect(findMissingHashtags("Hello #AI world", ["AI", "#ai", "Robotics"])).toEqual(["Robotics"]);
    xDraft.threadItems[0]!.text = "a".repeat(270);
    const stdThreadPayload = buildValidationPayload(xDraft, [], {
      includeCitations: false,
      citationsHeading: "Refs",
    });
    expect(
      validatePlatformDraft("x", stdThreadPayload, [], {
        tier: xDraft.xAccountTier,
        format: xDraft.xPostFormat,
      }).map((i) => i.code),
    ).toContain("thread-segment-too-long");

    // Switching tier to Premium raises limit to 25,000 WITHOUT destroying the user's thread!
    xDraft.xAccountTier = "premium";
    expect(xDraft.xPostFormat).toBe("thread");
    expect(xDraft.threadItems).toHaveLength(2);
    expect(
      validatePlatformDraft("x", stdThreadPayload, [], {
        tier: xDraft.xAccountTier,
        format: xDraft.xPostFormat,
      }),
    ).toEqual([]);

    // Switching format back to single merges thread cleanly without leaking (1/2) numbering.
    switchXDraftPostFormat(xDraft, "single");
    expect(xDraft.xAccountTier).toBe("premium");
    expect(xDraft.xPostFormat).toBe("single");
    expect(xDraft.threadItems).toEqual([]);
  });

  it("preserves X thread format across syncDraftContentFromSources and protects inline images on cover replace", () => {
    const src = createSourceInclusion({
      nodeId: "n1",
      spaceId: "s1",
      kind: "note",
      title: "Demo",
      ownText: "Source note paragraph with enough content for thread syncing.",
      quotedExcerpts: [],
      citations: [],
      assets: [
        {
          assetId: "src-inline",
          fileName: "diagram.png",
          mimeType: "image/png",
          width: 1200,
          height: 800,
          durationSeconds: null,
          thumbnailPath: null,
          byteSize: 1024,
          assetPath: "/tmp/diagram.png",
          kind: "image",
          faststartOk: null,
        },
      ],
      linkedNodes: [],
      isPrivateSource: false,
    });

    const xDraft = createInitialPlatformDraft("x", [src]);
    switchXDraftPostFormat(xDraft, "thread");
    syncDraftContentFromSources(xDraft, [src]);
    expect(xDraft.xPostFormat).toBe("thread");
    expect(xDraft.threadItems.length).toBeGreaterThan(0);

    // Replacing cover on Juejin preserves source inline images and replaces only prior manual covers.
    const juejinDraft = createInitialPlatformDraft("juejin", [src]);
    const manual1 = {
      assetId: "manual-1",
      fileName: "c1.jpg",
      mimeType: "image/jpeg",
      width: 1200,
      height: 800,
      durationSeconds: null,
      thumbnailPath: null,
      byteSize: 1024,
      assetPath: "/tmp/c1.jpg",
      kind: "image" as const,
      faststartOk: null,
    };
    const manual2 = { ...manual1, assetId: "manual-2", fileName: "c2.jpg", assetPath: "/tmp/c2.jpg" };
    mergeStagedLocalMediaIntoDraft(juejinDraft, [src], [manual1]);
    expect(compileDraftAssets(juejinDraft, [src]).map((a) => a.assetId)).toEqual(["manual-1", "src-inline"]);
    mergeStagedLocalMediaIntoDraft(juejinDraft, [src], [manual2]);
    expect(compileDraftAssets(juejinDraft, [src]).map((a) => a.assetId)).toEqual(["manual-2", "src-inline"]);
  });

  it("resolves accurate platform media copy and avoids self-named X icon stutter", () => {
    expect(isSelfNamedPlatformMark("x")).toBe(true);
    expect(isSelfNamedPlatformMark("juejin")).toBe(false);

    expect(
      resolveMediaStageCopy({
        platformId: "juejin",
        mediaMode: "images_only",
        isVideoActive: false,
        maxVideoCovers: 0,
      }),
    ).toEqual({
      headerKey: "spaces.publishing.media.articleCover",
      emptyButtonKey: "spaces.publishing.media.addCover",
      addMoreKey: "spaces.publishing.media.addMedia",
      replaceCoverKey: "spaces.publishing.media.replaceCover",
      coverBadgeKey: "spaces.publishing.media.cover",
    });

    expect(
      resolveMediaStageCopy({
        platformId: "x",
        mediaMode: "video_or_images",
        isVideoActive: false,
        maxVideoCovers: 0,
        xPostFormat: "single",
      }),
    ).toMatchObject({
      headerKey: "spaces.publishing.media.attachments",
      emptyButtonKey: "spaces.publishing.media.addMedia",
      coverBadgeKey: null,
    });

    expect(
      resolveMediaStageCopy({
        platformId: "x",
        mediaMode: "video_or_images",
        isVideoActive: false,
        maxVideoCovers: 0,
        xPostFormat: "thread",
      }).headerKey,
    ).toBe("spaces.publishing.media.firstTweetMedia");
  });
});
