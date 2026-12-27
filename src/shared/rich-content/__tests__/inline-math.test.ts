import { describe, expect, it } from "vitest";

import { findNextInlineMathStart, matchInlineMathAt, matchTrailingInlineMath } from "../markdown/inline-math";
import { createMarkdownRenderer } from "../markdown/renderer";
import { mountMermaidSvg } from "../mermaid/renderer";

describe("inline-math parser (Pandoc tex_math_dollars + currency safety)", () => {
  it("keeps bold currency ranges and CJK prose intact instead of misparsing them as math", () => {
    const prose =
      "需要特别指出的是：**$13,500** 的基础版（23 DoF）明确锁定 SDK；**G1 EDU** 系列从 **$43,900** 起步，经 **$53,900** 延伸至 **$60,000–$73,900**。";
    expect(findNextInlineMathStart(prose)).toBe(-1);

    const tableCell = "宇树以 **$13.5K** 击穿心智锚点，但科研/开发者真正可用起跳价为 **$43.9K**";
    expect(findNextInlineMathStart(tableCell)).toBe(-1);

    const splitRange = "→ $53,900–$**73,900**（EDU Plus/Ultimate）";
    expect(findNextInlineMathStart(splitRange)).toBe(-1);

    const html = createMarkdownRenderer().render(prose);
    expect(html).not.toContain('data-type="inline-math"');
    expect(html).toContain("<strong>$13,500</strong>");
    expect(html).toContain("<strong>$43,900</strong>");
  });

  it("handles escaped \\$ inside inline math without prematurely terminating the formula", () => {
    const line =
      "人工时薪为 $w = \\$28/\\text{h}$，节拍效率系数为 $\\eta \\in (0, 1]$，年电耗为 $C_{\\text{energy}}$。";
    const firstStart = findNextInlineMathStart(line);
    const first = matchInlineMathAt(line, firstStart);
    expect(first?.latex).toBe("w = \\$28/\\text{h}");

    const html = createMarkdownRenderer().render(line);
    expect(html).toContain('data-latex="w = \\$28/\\text{h}"');
    expect(html).toContain('data-latex="\\eta \\in (0, 1]"');
    expect(html).toContain('data-latex="C_{\\text{energy}}"');
  });

  it("allows CJK text inside \\text{...} commands while rejecting raw CJK prose", () => {
    const valid = "$T_{\\text{payback}} \\le 18\\text{ 个月}$";
    expect(matchInlineMathAt(valid, 0)?.latex).toBe("T_{\\text{payback}} \\le 18\\text{ 个月}");
    expect(matchTrailingInlineMath(valid)?.latex).toBe("T_{\\text{payback}} \\le 18\\text{ 个月}");

    const invalid = "$39B 投后估值与 $7B IPO 目标";
    expect(findNextInlineMathStart(invalid)).toBe(-1);
  });

  it("wraps Markdown tables in a horizontal scroll container to prevent column crushing", () => {
    const md = "| Col A | Col B |\n| --- | --- |\n| Figure AI | Unitree G1 |";
    const html = createMarkdownRenderer().render(md);
    expect(html).toContain('<div class="ui-table-scroll"><table>');
    expect(html).toContain("</table>\n</div>");
  });
});

describe("mountMermaidSvg HTML5 foreignObject compatibility", () => {
  it("mounts Mermaid SVGs containing unclosed HTML5 <br> inside <foreignObject>", () => {
    const svgWithHtmlBr =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 180"><g><foreignObject width="120" height="40"><div xmlns="http://www.w3.org/1999/xhtml">Line 1<br>Line 2</div></foreignObject></g></svg>';
    const host = document.createElement("div");
    const size = mountMermaidSvg(host, svgWithHtmlBr);
    expect(size).toEqual({ widthPx: 420, heightPx: 180 });
    expect(host.shadowRoot?.querySelector("svg")).not.toBeNull();
  });
});
