import { describe, expect, it } from "vitest";

import { evaluateDirectPostMatch, extractXStatusHandle, SNAPSHOT_READERS } from "../completion/page-verifier";
import { classifyPostPublishUrl, resolveTargetPublishStatus } from "../completion/rules";
import type { AdapterJob } from "../composer/adapter-contract";
import { derivePublishMatchText, isTextContentMatch } from "../metrics/matching";

describe("classifyPostPublishUrl", () => {
  it("separates dedicated success pages from creator list verify_account pages", () => {
    expect(
      classifyPostPublishUrl("juejin", "https://juejin.cn/published", "https://juejin.cn/editor/drafts/1"),
    ).toEqual({ kind: "dedicated_success" });
    expect(
      classifyPostPublishUrl(
        "juejin",
        "https://juejin.cn/creator/content/article/essays",
        "https://juejin.cn/editor/drafts/1",
      ),
    ).toEqual({ kind: "verify_account" });
    expect(
      classifyPostPublishUrl(
        "xiaohongshu",
        "https://creator.xiaohongshu.com/publish/success",
        "https://creator.xiaohongshu.com/publish/publish",
      ),
    ).toEqual({ kind: "dedicated_success" });
    expect(
      classifyPostPublishUrl(
        "xiaohongshu",
        "https://creator.xiaohongshu.com/new/note-manager",
        "https://creator.xiaohongshu.com/publish/publish",
      ),
    ).toEqual({ kind: "verify_account" });
    expect(classifyPostPublishUrl("x", "https://x.com/home", "https://x.com/compose/post")).toEqual({
      kind: "verify_account",
    });
  });

  it("extracts canonical direct post URLs across platforms", () => {
    expect(
      classifyPostPublishUrl("juejin", "https://juejin.cn/post/7481928374651234567?utm_source=test"),
    ).toEqual({
      kind: "direct_post",
      externalUrl: "https://juejin.cn/post/7481928374651234567",
    });
    expect(classifyPostPublishUrl("zhihu", "https://zhuanlan.zhihu.com/p/123456789?foo=bar")).toEqual({
      kind: "direct_post",
      externalUrl: "https://zhuanlan.zhihu.com/p/123456789",
    });
    expect(
      classifyPostPublishUrl("csdn", "https://blog.csdn.net/demo_user/article/details/140000001?spm=1"),
    ).toEqual({
      kind: "direct_post",
      externalUrl: "https://blog.csdn.net/demo_user/article/details/140000001",
    });
    expect(classifyPostPublishUrl("x", "https://x.com/knovum/status/1900000000000000001?s=20")).toEqual({
      kind: "direct_post",
      externalUrl: "https://x.com/knovum/status/1900000000000000001",
    });
    expect(
      classifyPostPublishUrl("youtube", "https://www.youtube.com/shorts/dQw4w9WgXcQ?feature=share"),
    ).toEqual({
      kind: "direct_post",
      externalUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    });
  });

  it("ignores unchanged editor URLs and YouTube upload modal URLs", () => {
    const url = "https://juejin.cn/creator/content/article/essays";
    expect(classifyPostPublishUrl("juejin", url, url)).toBeNull();
    expect(
      classifyPostPublishUrl("youtube", "https://studio.youtube.com/channel/UC123/videos/upload?d=ud"),
    ).toBeNull();
    expect(classifyPostPublishUrl("youtube", "https://studio.youtube.com/channel/UC123/videos")).toEqual({
      kind: "verify_account",
    });
  });

  it("distinguishes scheduled vs published status on landing signals", () => {
    const now = 1_700_000_000_000;
    expect(resolveTargetPublishStatus({ kind: "dedicated_success" }, now + 3_600_000, now)).toBe("scheduled");
    expect(resolveTargetPublishStatus({ kind: "verify_account" }, null, now)).toBe("published");
    expect(
      resolveTargetPublishStatus(
        { kind: "direct_post", externalUrl: "https://juejin.cn/post/1" },
        now + 3_600_000,
        now,
      ),
    ).toBe("published");
  });
});

describe("evaluateDirectPostMatch", () => {
  it("rejects browsing another user's X tweet, missing handle, and stale own tweets", () => {
    expect(extractXStatusHandle("https://x.com/halfxai/status/2137719526162858209")).toBe("halfxai");
    expect(
      evaluateDirectPostMatch({
        platformId: "x",
        url: "https://x.com/halfxai/status/2137719526162858209",
        snapshot: {
          loggedInHandle: "Zane_Twi",
          authorHandle: "halfxai",
          publishedAt: null,
          texts: ["卧槽，求求你跟Muse不要再说高级一点、样式不对"],
        },
        matchText: "撒谎被中央巡查组拆穿后尴尬地笑了_百度搜索",
      }),
    ).toBe(false);

    // Even if another user copied the exact same text, handle mismatch MUST reject!
    expect(
      evaluateDirectPostMatch({
        platformId: "x",
        url: "https://x.com/halfxai/status/2137719526162858209",
        snapshot: {
          loggedInHandle: "Zane_Twi",
          authorHandle: "halfxai",
          publishedAt: null,
          texts: ["撒谎被中央巡查组拆穿后尴尬地笑了_百度搜索"],
        },
        matchText: "撒谎被中央巡查组拆穿后尴尬地笑了_百度搜索",
      }),
    ).toBe(false);

    // Fails closed when logged-in X handle cannot be verified.
    expect(
      evaluateDirectPostMatch({
        platformId: "x",
        url: "https://x.com/Zane_Twi/status/2137719526162858299",
        snapshot: {
          loggedInHandle: null,
          authorHandle: null,
          publishedAt: null,
          texts: ["撒谎被中央巡查组拆穿后尴尬地笑了_百度搜索"],
        },
        matchText: "撒谎被中央巡查组拆穿后尴尬地笑了_百度搜索",
      }),
    ).toBe(false);

    // Rejects an older own tweet published long before this draft was created.
    const createdAt = 1_750_000_000_000;
    expect(
      evaluateDirectPostMatch({
        platformId: "x",
        url: "https://x.com/Zane_Twi/status/2137719526162858299",
        snapshot: {
          loggedInHandle: "Zane_Twi",
          authorHandle: null,
          publishedAt: createdAt - 60 * 60 * 1000,
          texts: ["每周复盘：产品进展总结"],
        },
        matchText: "每周复盘：产品进展总结",
        createdAt,
      }),
    ).toBe(false);
  });

  it("accepts own X tweet when handle, recency, and content match, and rejects short generic headings", () => {
    const createdAt = 1_750_000_000_000;
    expect(
      evaluateDirectPostMatch({
        platformId: "x",
        url: "https://x.com/Zane_Twi/status/2137719526162858299",
        snapshot: {
          loggedInHandle: "zane_twi",
          authorHandle: null,
          publishedAt: createdAt + 10_000,
          texts: ["撒谎被中央巡查组拆穿后尴尬地笑了_百度搜索\n\n月3日上午，中央安全生产考核巡查组检查"],
        },
        matchText: "撒谎被中央巡查组拆穿后尴尬地笑了_百度搜索",
        createdAt,
      }),
    ).toBe(true);

    // Short unrelated 8-char heading inside a long draft must NOT false-positive.
    expect(
      isTextContentMatch(
        "2026 人形机器人赛道 IC 投资决策备忘录：核心供应链深度调研与估值拆解",
        "核心供应链深度调",
      ),
    ).toBe(false);
  });

  it("keeps all injected snapshot readers MV3-serializable with zero outer-scope references", () => {
    for (const reader of Object.values(SNAPSHOT_READERS)) {
      const fn = new Function(`return (${reader.toString()})`)();
      expect(typeof fn).toBe("function");
    }
  });
});

describe("derivePublishMatchText", () => {
  const basePayload: AdapterJob["payload"] = {
    title: "草稿标题",
    bodyMarkdown: "",
    bodyHtml: "",
    plainText: "第一行正文内容足够长用于精准匹配\n第二行正文内容",
    tags: [],
    postMode: "post",
    assetIds: [],
    coverAssetId: null,
    threadItems: [{ id: "1", text: "🔥\n#AI\nTL;DR\n这里才是真正有辨识度的推文核心正文内容", assetIds: [] }],
    scheduledAt: null,
  };

  it("skips emoji/hashtag-only openers and combines short first lines consistently with Rust", () => {
    expect(derivePublishMatchText("x", basePayload)).toBe("TL;DR 这里才是真正有辨识度的推文核心正文内容");
    expect(derivePublishMatchText("x", { ...basePayload, postMode: "article" })).toBe("草稿标题");
    expect(derivePublishMatchText("instagram", basePayload)).toBe(
      "第一行正文内容足够长用于精准匹配 第二行正文内容",
    );
    expect(derivePublishMatchText("linkedin", basePayload)).toBe(
      "第一行正文内容足够长用于精准匹配 第二行正文内容",
    );
    expect(derivePublishMatchText("juejin", basePayload)).toBe("草稿标题");
  });
});
