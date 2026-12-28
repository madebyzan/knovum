import { describe, expect, it } from "vitest";

import type { PublishSourceNode } from "../../../../shared/contracts/generated/spaces/PublishSourceNode";
import { buildInitialCardSlides } from "../cards/card-templates";
import { getPlatformSpec, SOCIAL_PLATFORM_CATALOG } from "../destinations/catalog";
import { measurePlatformTextLength } from "../destinations/destination-spec";
import { validatePlatformDraft } from "../destinations/validation";
import { applyGeneratedTextToDraft, buildDispatchPayload, createInitialPlatformDraft } from "../draft-state";
import {
  applySlashCommand,
  detectSlashCommand,
  toggleInlineWrap,
  toggleLinePrefix,
} from "../formatting/markdown-commands";
import { markdownToCleanPlainText } from "../formatting/plain-text";
import { renderStyledPublishHtml } from "../formatting/rich-html";
import { DEFAULT_RICH_ARTICLE_THEME_ID } from "../formatting/themes";
import { parseStructuredSocialPost, splitIntoThreadSegments } from "../formatting/thread-splitter";
import { buildAiSourceFragments, createSourceInclusion } from "../source-inclusion";

function sampleSourceNode(overrides: Partial<PublishSourceNode> = {}): PublishSourceNode {
  return {
    nodeId: "node-1",
    spaceId: "space-1",
    kind: "note",
    title: "Local-First Knowledge Synthesis",
    ownText: "## Core Idea\n\nKnowledge works best when it stays grounded in local notes.",
    quotedExcerpts: ["Local-first software keeps ownership on the user's device."],
    citations: [
      {
        label: "Ink & Switch",
        url: "https://www.inkandswitch.com/local-first/",
        sourceNodeId: "node-1",
        quotedText: null,
      },
    ],
    assets: [],
    linkedNodes: [
      {
        nodeId: "node-hidden",
        kind: "file",
        title: "Private Draft PDF",
        relationKind: "supports",
        excerpt: "Confidential benchmark numbers",
        isPrivateSource: true,
      },
    ],
    isPrivateSource: false,
    ...overrides,
  };
}

describe("social publishing catalog & weighted length", () => {
  it("registers all 13 China and international platforms", () => {
    expect(SOCIAL_PLATFORM_CATALOG).toHaveLength(13);
    expect(SOCIAL_PLATFORM_CATALOG.filter((p) => p.region === "china")).toHaveLength(8);
    expect(SOCIAL_PLATFORM_CATALOG.filter((p) => p.region === "international")).toHaveLength(5);
  });

  it("measures X weighted length with CJK=2 and URL=23", () => {
    const xSpec = getPlatformSpec("x");
    const len = measurePlatformTextLength("你好 https://example.com/very/long/url/with/many/segments", xSpec);
    // 2 CJK chars (4) + 1 space (1) + 1 URL (23) = 28
    expect(len).toBe(28);
  });
});

describe("rich HTML formatting & sanitization", () => {
  it("renders modern gallery-white WeChat HTML with clean hierarchy, callouts, footnotes, and light syntax code", () => {
    const html = renderStyledPublishHtml({
      markdown: [
        "## 核心架构设计",
        "",
        "支持Knovum100%本地运行，==重点结论==见[官方文档](https://knovum.app/docs)与 `code` <script>alert(1)</script>。",
        "",
        "- 本地优先存储",
        "- 零云端锁定",
        "",
        "> [!TIP]",
        "> 粘贴到公众号时外链会自动转为文末脚注。",
        "",
        "```ts",
        "const ready = true;",
        "```",
      ].join("\n"),
      citations: [
        {
          label: "Primary Source",
          url: "https://example.com/source",
          sourceNodeId: "n1",
          quotedText: null,
        },
      ],
    });
    expect(html).toContain(`data-knovum-theme="${DEFAULT_RICH_ARTICLE_THEME_ID}"`);
    expect(html).toContain("支持 Knovum100% 本地运行");
    expect(html).toContain("#F3EEDB");
    expect(html).toContain("参考链接");
    expect(html).toContain("https://knovum.app/docs");
    expect(html).toContain("Primary Source");
    expect(html).toContain(">建议</p>");
    expect(html).toContain("#CF222E");
    expect(html).toContain("#F6F7F9");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("REFERENCES");
    expect(html).not.toContain("Songti");
    expect(html).not.toContain("linear-gradient");
    expect(html).not.toContain("text-align:justify");
  });

  it("extracts clean plain text with verified citations and cleans tables/callouts", () => {
    const plain = markdownToCleanPlainText(
      "> [!NOTE]\n> Intro line.\n\n## Heading\n\n**Bold** ==key== insight.\n\n| A | B |\n| :--- | --- |\n| 公募 | 相对收益 |",
      [{ label: "Ref", url: "https://example.com", sourceNodeId: "n1", quotedText: null }],
    );
    expect(plain).toContain("Intro line.");
    expect(plain).toContain("Bold key insight.");
    expect(plain).toContain("公募 · 相对收益");
    expect(plain).not.toContain("[!NOTE]");
    expect(plain).not.toContain(":---");
    expect(plain).toContain("[1] Ref: https://example.com");
  });
});

describe("thread splitter & structured AI parser", () => {
  it("splits long text into weighted <=280 X thread segments with numbering", () => {
    const longText = Array.from(
      { length: 12 },
      (_, idx) =>
        `Paragraph ${idx + 1}: Building local-first tools gives creators durable ownership over their research and writing.`,
    ).join("\n\n");
    const segments = splitIntoThreadSegments(longText);
    expect(segments.length).toBeGreaterThan(2);
    const xSpec = getPlatformSpec("x");
    for (const seg of segments) {
      expect(measurePlatformTextLength(seg.text, xSpec)).toBeLessThanOrEqual(280);
    }
    expect(segments[0]!.text).toContain("(1/");
  });

  it("parses structured AI section blocks for Xiaohongshu cards and X threads", () => {
    const parsed = parseStructuredSocialPost(`
===TITLE===
知识如何真正流动起来
===SUBTITLE===
从本地笔记到多平台发布
===DIGEST===
把沉淀的知识一键排版并交回用户发布。
===BODY===
正文内容。
===THREAD===
First tweet
---TWEET---
Second tweet
===CARDS===
封面标题
要点一
要点二
---CARD---
第二张卡
核心结论
===TAGS===
#知识管理, 本地优先, 效率工具
`);
    expect(parsed.title).toBe("知识如何真正流动起来");
    expect(parsed.threadTexts).toEqual(["First tweet", "Second tweet"]);
    expect(parsed.cardSlides).toHaveLength(2);
    expect(parsed.cardSlides[0]!.bullets).toEqual(["要点一", "要点二"]);
    expect(parsed.tags).toEqual(["知识管理", "本地优先", "效率工具"]);
  });
});

describe("privacy defaults & constraint validation", () => {
  it("keeps linked evidence OFF by default and separates authorship kinds", () => {
    const inclusion = createSourceInclusion(sampleSourceNode());
    expect(inclusion.includeLinkedEvidence).toBe(false);

    const fragmentsDefault = buildAiSourceFragments([inclusion]);
    expect(fragmentsDefault.map((f) => f.authorKind)).toEqual(["user_note", "quoted_source"]);
    expect(fragmentsDefault.some((f) => f.content.includes("Confidential"))).toBe(false);

    inclusion.includeLinkedEvidence = true;
    const fragmentsOptIn = buildAiSourceFragments([inclusion]);
    expect(fragmentsOptIn.map((f) => f.authorKind)).toEqual([
      "user_note",
      "quoted_source",
      "linked_evidence",
    ]);
  });

  it("validates Xiaohongshu title limit and required image warning", () => {
    const inclusion = createSourceInclusion(sampleSourceNode());
    const draft = createInitialPlatformDraft("xiaohongshu", [inclusion]);
    draft.title = "这是一个故意超过小红书二十字限制的非常长的测试标题";
    const payload = buildDispatchPayload(draft, [inclusion], {
      includeCitations: true,
      citationsHeading: "参考链接",
    });
    const issues = validatePlatformDraft("xiaohongshu", payload, []);
    const codes = issues.map((i) => i.code);
    expect(codes).toContain("title-too-long");
    expect(codes).toContain("xiaohongshu-needs-image");
  });

  it("builds initial slides and applies generated output cleanly", () => {
    const slides = buildInitialCardSlides(
      "Title",
      "## Section A\n- Point 1\n## Section B\n- Point 2",
      "Knovum",
    );
    expect(slides.length).toBeGreaterThanOrEqual(2);
    const draft = createInitialPlatformDraft("x", [createSourceInclusion(sampleSourceNode())]);
    applyGeneratedTextToDraft(
      draft,
      "===TITLE===\nIgnored\n===BODY===\nSummary\n===THREAD===\nTweet one\n---TWEET---\nTweet two\n===TAGS===\nknovum",
    );
    expect(draft.threadItems).toHaveLength(2);
    expect(draft.tags).toEqual(["knovum"]);
  });
});

describe("line-safe markdown commands & slash triggers", () => {
  it("toggles heading on full line without splitting mid-sentence selections", () => {
    const src = "第一行\n系统梳理中国股市的研究路径\n第三行";
    const start = src.indexOf("国股市");
    const res = toggleLinePrefix(src, start, start + 3, "## ");
    expect(res.nextValue).toBe("第一行\n## 系统梳理中国股市的研究路径\n第三行");
    const toggledOff = toggleLinePrefix(res.nextValue, res.selectionStart, res.selectionEnd, "## ");
    expect(toggledOff.nextValue).toBe(src);
  });

  it("wraps and cleanly unwraps inline markdown markers", () => {
    const wrapped = toggleInlineWrap("核心结论", { start: 0, end: 4 }, { open: "**", close: "**" });
    expect(wrapped.nextValue).toBe("**核心结论**");
    const unwrapped = toggleInlineWrap(
      wrapped.nextValue,
      { start: wrapped.selectionStart, end: wrapped.selectionEnd },
      { open: "**", close: "**" },
    );
    expect(unwrapped.nextValue).toBe("核心结论");
  });

  it("detects line-start slash commands and inserts callouts cleanly", () => {
    const src = "前文\n/tip";
    const hit = detectSlashCommand(src, src.length);
    expect(hit).toEqual({ start: 3, end: 7, query: "tip" });
    const applied = applySlashCommand(src, hit!, "tip");
    expect(applied.nextValue).toBe("前文\n> [!TIP]\n> ");
  });
});
