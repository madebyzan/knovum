import { describe, expect, it } from "vitest";

import { getPlatformSpec } from "../destinations/catalog";
import { buildPlatformPromptGuide } from "../destinations/prompt-guide";
import { inlineRasterizedMermaidDiagrams } from "../diagram-staging";
import { convertLatexMathToUnicode } from "../formatting/latex-to-unicode";
import { markdownToCleanPlainText } from "../formatting/plain-text";
import { extractPlatformInitialBody } from "../formatting/platform-content";
import { sanitizeKnovumMarkdownForPublish } from "../formatting/publish-markdown";
import { renderStyledPublishHtml } from "../formatting/rich-html";

describe("sanitizeKnovumMarkdownForPublish", () => {
  it("strips Knovum citations, table metadata comments, wikilinks, and container directives while preserving code", () => {
    const dirty = [
      "这一图片节点 [C1][C2]。结尾留着提问 [C6]——说明问题。",
      "",
      "The claim [C3] proves it [C4]. Keep `[C1]` in code.",
      "",
      "双链 [[11月份工作|工作总结]] 与 [[11yuef]]。",
      "",
      "| 市场/板块 | 主要功能 | 投资者门槛 |",
      "| --- | --- | --- |",
      "| <!-- bg:gray --> 上海证券交易所主板 | <!-- align:center --> 大型成熟企业上市 | 普通投资者可参与 |",
      "",
      ':::split{side="right"}',
      "分栏正文。",
      ":::",
      "",
      "```md",
      "<!-- bg:gray --> [C1] [[Raw]]",
      "```",
    ].join("\n");

    const cleaned = sanitizeKnovumMarkdownForPublish(dirty);
    expect(cleaned).toContain("这一图片节点。结尾留着提问——说明问题。");
    expect(cleaned).toContain("The claim proves it. Keep `[C1]` in code.");
    expect(cleaned).toContain("双链 工作总结 与 11yuef。");
    expect(cleaned).toContain("| 上海证券交易所主板 | 大型成熟企业上市 | 普通投资者可参与 |");
    expect(cleaned).not.toContain(":::split");
    expect(cleaned).toContain("<!-- bg:gray --> [C1] [[Raw]]");

    const html = renderStyledPublishHtml({ markdown: dirty });
    expect(html).not.toContain("[C1][C2]");
    expect(html).not.toContain("bg:gray --&gt; 上海");
    expect(html).toContain("white-space:nowrap");
    expect(html).toContain("min-width:104px");

    const plain = markdownToCleanPlainText(dirty);
    expect(plain).toContain("这一图片节点。结尾留着提问——说明问题。");
    expect(plain).not.toContain("[C1][C2]");
    expect(plain).not.toContain("bg:gray --> 上海");
    expect(plain).toContain("上海证券交易所主板 · 大型成熟企业上市 · 普通投资者可参与");
  });

  it("converts LaTeX math to readable Unicode while never corrupting currency amounts", () => {
    const sample = [
      "Figure AI 官宣 $1B+ 融资与 $39B 投后估值（$13.5K–$43.9K）。",
      "",
      "$$",
      "R_{\\text{market}} \\approx \\Delta \\text{Earnings} + \\Delta \\text{Valuation} + \\Delta \\text{Dividend Yield}",
      "$$",
      "",
      "市盈率 PE：$PE = \\frac{P}{EPS}$，市净率 $PB = \\frac{P}{BPS}$，股息率 $Y = \\frac{D}{P}$，$EV/EBITDA$，$PEG = \\frac{PE}{g}$。",
    ].join("\n");

    const converted = convertLatexMathToUnicode(sample);
    expect(converted).toContain("$1B+ 融资与 $39B 投后估值（$13.5K–$43.9K）");
    expect(converted).toContain("R_market ≈ ΔEarnings + ΔValuation + ΔDividend Yield");
    expect(converted).toContain("PE = P / EPS");
    expect(converted).toContain("PB = P / BPS");
    expect(converted).toContain("Y = D / P");
    expect(converted).toContain("EV/EBITDA");
    expect(converted).toContain("PEG = PE / g");
    expect(converted).not.toContain("\\frac");
    expect(converted).not.toContain("\\text{");
  });

  it("applies verified per-platform capability matrices cleanly without mixing platform rules", () => {
    const source = [
      "核心观点 [C1]，参考 [官网](https://example.com)。",
      "",
      "市盈率 $PE = \\frac{P}{EPS}$。",
      "",
      "> [!NOTE]",
      "> 提示内容。",
      "",
      "---",
      "",
      "- 要点一",
      "- 要点二",
      "",
      "```mermaid",
      "flowchart TD",
      "  A --> B",
      "```",
      "",
      "```ts",
      "export const ready = true;",
      "```",
    ].join("\n");

    // Xiaohongshu: plain text, Unicode math, no mermaid, no code fences, no HR, no raw URLs.
    const xhsBody = extractPlatformInitialBody(source, getPlatformSpec("xiaohongshu"));
    expect(xhsBody).toContain("核心观点，参考 官网。");
    expect(xhsBody).toContain("市盈率 PE = P / EPS。");
    expect(xhsBody).toContain("• 要点一");
    expect(xhsBody).not.toContain("https://example.com");
    expect(xhsBody).not.toContain("---");
    expect(xhsBody).not.toContain("flowchart TD");
    expect(xhsBody).not.toContain("export const ready");

    // Juejin: native LaTeX & Mermaid, downgrades [!NOTE] callouts cleanly.
    const juejinBody = extractPlatformInitialBody(source, getPlatformSpec("juejin"));
    expect(juejinBody).toContain("$PE = \\frac{P}{EPS}$");
    expect(juejinBody).toContain("```mermaid");
    expect(juejinBody).toContain("export const ready = true;");
    expect(juejinBody).not.toContain("[!NOTE]");

    // Zhihu: native LaTeX, strips Mermaid (unsupported natively on Zhihu).
    const zhihuBody = extractPlatformInitialBody(source, getPlatformSpec("zhihu"));
    expect(zhihuBody).toContain("$PE = \\frac{P}{EPS}$");
    expect(zhihuBody).not.toContain("flowchart TD");
    expect(zhihuBody).not.toContain("[!NOTE]");

    // Reddit: Markdown with Unicode math (no native LaTeX) & no Mermaid.
    const redditBody = extractPlatformInitialBody(source, getPlatformSpec("reddit"));
    expect(redditBody).toContain("市盈率 PE = P / EPS。");
    expect(redditBody).toContain("export const ready = true;");
    expect(redditBody).not.toContain("flowchart TD");

    // WeChat HTML: styled callouts, Unicode math (paste-safe), no Mermaid, footnote links.
    const wechatHtml = renderStyledPublishHtml({
      markdown: source,
      capabilities: getPlatformSpec("wechat_official").capabilities,
    });
    expect(wechatHtml).toContain("PE = P / EPS");
    expect(wechatHtml).not.toContain("flowchart TD");
    expect(wechatHtml).toContain("https://example.com");
  });

  it("merges inline styles on aligned Markdown tables, rasterizes Mermaid into assets, and builds prompt constraints", () => {
    const alignedTableHtml = renderStyledPublishHtml({
      markdown: "| 投资者类型 | 主要行为特征 |\n| :--- | ---: |\n| 公募基金 | 相对收益考核 |",
    });
    expect(alignedTableHtml).toContain("white-space:nowrap;min-width:88px;text-align:left");
    expect(alignedTableHtml).toContain(
      "min-width:104px;vertical-align:top;word-break:normal;text-align:right",
    );

    const diagramCode = "flowchart TD\n  A --> B";
    const stagedAsset = {
      assetId: "diag-1",
      fileName: "diagram-1.png",
      mimeType: "image/png",
      width: 1200,
      height: 800,
      durationSeconds: null,
      thumbnailPath: null,
      byteSize: 12345,
      assetPath: "/tmp/diagram-1.png",
      kind: "rendered_card" as const,
      faststartOk: null,
    };
    const rasterized = inlineRasterizedMermaidDiagrams(
      `前文。\n\n\`\`\`mermaid\n${diagramCode}\n\`\`\`\n\n后文。`,
      new Map([[diagramCode, stagedAsset]]),
    );
    expect(rasterized.assets).toHaveLength(1);
    expect(rasterized.markdown).not.toContain("flowchart TD");
    expect(rasterized.markdown).toContain("diagram-1.png");

    const xhsPrompt = buildPlatformPromptGuide(getPlatformSpec("xiaohongshu"));
    expect(xhsPrompt).toContain("Title <= 20 chars");
    expect(xhsPrompt).toContain("Body <= 1000 chars");
    expect(xhsPrompt).toContain("NO raw URLs");
  });

  it("cleans details/summary HTML, backslash escapes, HTML entities, and bare URLs on strip_url platforms", () => {
    const raw = [
      "Git\\_分支规范实与避坑指南.pptx",
      "",
      "https://www.google.com/search?q=knovum&amp;oq=knovum+&amp;gs\\_lcrp=abc",
      "",
      "<details>",
      "<summary>FAQ</summary>",
      "",
      "Dddddddddddddd",
      "</details>",
    ].join("\n");

    const xhs = extractPlatformInitialBody(raw, getPlatformSpec("xiaohongshu"));
    expect(xhs).toContain("Git_分支规范实与避坑指南.pptx");
    expect(xhs).toContain("FAQ");
    expect(xhs).toContain("Dddddddddddddd");
    expect(xhs).not.toContain("<details>");
    expect(xhs).not.toContain("<summary>");
    expect(xhs).not.toContain("\\_");
    expect(xhs).not.toContain("&amp;");
    expect(xhs).not.toContain("https://www.google.com");

    const x = extractPlatformInitialBody(raw, getPlatformSpec("x"));
    expect(x).toContain("https://www.google.com/search?q=knovum&oq=knovum+&gs_lcrp=abc");
    expect(x).not.toContain("&amp;");
    expect(x).not.toContain("<details>");
  });

  it("handles math commands, snake_case, CJK after URLs, CRLF, footnote entities, and draft invariants", () => {
    // Math: subscripts inside markdown-it must not turn into <em>, and functions/arrows/roots survive.
    const mathSrc =
      "式子 $a_1 + b_2$ 与 $\\log(n) + \\sin^2\\theta$，$A \\leftrightarrow B$，$\\sqrt[3]{x}$。";
    const mathPlain = convertLatexMathToUnicode(mathSrc);
    expect(mathPlain).toContain("log(n)");
    expect(mathPlain).toContain("sin²");
    expect(mathPlain).toContain("↔");
    expect(mathPlain).toContain("∛x");

    const mathHtml = renderStyledPublishHtml({
      markdown: mathSrc,
      capabilities: getPlatformSpec("zhihu").capabilities,
    });
    expect(mathHtml).not.toContain("<em>");
    expect(mathHtml).toContain("katex");

    // Plain-text: preserve snake_case identifiers, stop bare URL stripping before CJK, normalize CRLF.
    const plain = markdownToCleanPlainText(
      "变量 foo_bar_baz 与 https://example.com/a?x=1。下一句分析\r\n\r\n第二段",
      [],
      getPlatformSpec("xiaohongshu").capabilities,
    );
    expect(plain).toContain("foo_bar_baz");
    expect(plain).not.toContain("https://example.com");
    expect(plain).toContain("下一句分析");
    expect(plain).toContain("第二段");

    // Rich HTML: footnote labels containing `&` must not double-escape into `&amp;amp;`.
    const fnHtml = renderStyledPublishHtml({
      markdown: "参考 [R&D 报告](https://example.com/rd)。",
      capabilities: getPlatformSpec("wechat_official").capabilities,
    });
    expect(fnHtml).toContain("R&amp;D 报告");
    expect(fnHtml).not.toContain("&amp;amp;");
  });
});
