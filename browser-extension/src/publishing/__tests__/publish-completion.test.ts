import { describe, expect, it } from "vitest";

import { classifyPostPublishUrl, resolveTargetPublishStatus } from "../completion/rules";

describe("classifyPostPublishUrl", () => {
  it("recognizes Juejin published landing and direct post URLs", () => {
    expect(
      classifyPostPublishUrl("juejin", "https://juejin.cn/published", "https://juejin.cn/editor/drafts/1"),
    ).toEqual({
      kind: "published_landing",
    });
    expect(
      classifyPostPublishUrl("juejin", "https://juejin.cn/post/7481928374651234567?utm_source=test"),
    ).toEqual({
      kind: "direct_post",
      externalUrl: "https://juejin.cn/post/7481928374651234567",
    });
    expect(classifyPostPublishUrl("juejin", "https://juejin.cn/editor/drafts/7481928374")).toBeNull();
  });

  it("extracts canonical direct post URLs across platforms", () => {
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
      kind: "published_landing",
    });
  });

  it("distinguishes scheduled vs published status on landing pages", () => {
    const now = 1_700_000_000_000;
    expect(resolveTargetPublishStatus({ kind: "published_landing" }, now + 3_600_000, now)).toBe("scheduled");
    expect(resolveTargetPublishStatus({ kind: "published_landing" }, null, now)).toBe("published");
    expect(
      resolveTargetPublishStatus(
        { kind: "direct_post", externalUrl: "https://juejin.cn/post/1" },
        now + 3_600_000,
        now,
      ),
    ).toBe("published");
  });
});
