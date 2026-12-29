import { renderToString as renderKatexToString } from "katex";
import type { MarkdownIt } from "markdown-it";

import { matchInlineMathAt } from "../../../../shared/rich-content/markdown/inline-math";
import { latexExpressionToUnicode } from "./latex-to-unicode";

function escapeMathHtml(raw: string): string {
  return raw.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

/** Registers block (`$$...$$`) and inline (`$...$`) math rules directly on a MarkdownIt instance. */
export function registerPublishMathPlugin(md: MarkdownIt, mode: "katex" | "unicode"): void {
  md.block.ruler.before("fence", "publish_math_block", (state, startLine, endLine, silent) => {
    if (state.sCount[startLine]! - state.blkIndent >= 4) return false;
    const startPos = state.bMarks[startLine]! + state.tShift[startLine]!;
    const maxPos = state.eMarks[startLine]!;
    if (state.src.slice(startPos, startPos + 2) !== "$$") return false;
    const firstRest = state.src.slice(startPos + 2, maxPos).trim();
    if (firstRest.endsWith("$$") && firstRest.length > 2) {
      if (silent) return true;
      const token = state.push("publish_math_block", "div", 0);
      token.content = firstRest.slice(0, -2).trim();
      state.line = startLine + 1;
      return true;
    }
    let nextLine = startLine + 1;
    while (nextLine < endLine) {
      const lineStart = state.bMarks[nextLine]! + state.tShift[nextLine]!;
      const lineEnd = state.eMarks[nextLine]!;
      const lineTrimmed = state.src.slice(lineStart, lineEnd).trimEnd();
      if (lineTrimmed.endsWith("$$")) {
        if (silent) return true;
        const middle = state.getLines(startLine + 1, nextLine, state.tShift[startLine]!, true);
        const closingRest = lineTrimmed.slice(0, -2).trim();
        const parts = [firstRest, middle.trim(), closingRest].filter(Boolean);
        const token = state.push("publish_math_block", "div", 0);
        token.content = parts.join("\n").trim();
        state.line = nextLine + 1;
        return true;
      }
      nextLine += 1;
    }
    return false;
  });

  md.inline.ruler.before("escape", "publish_math_inline", (state, silent) => {
    const matched = matchInlineMathAt(state.src, state.pos, state.posMax);
    if (!matched) return false;
    if (!silent) {
      const token = state.push("publish_math_inline", "span", 0);
      token.content = matched.latex;
    }
    state.pos = matched.end;
    return true;
  });

  const renderMath = (expr: string, displayMode: boolean) => {
    if (mode === "katex") {
      return renderKatexToString(expr.trim(), { displayMode, output: "html", throwOnError: false });
    }
    const text = escapeMathHtml(latexExpressionToUnicode(expr));
    return displayMode
      ? `<p style="margin:20px 0;text-align:center;font-family:Georgia,serif;">${text}</p>`
      : `<span>${text}</span>`;
  };
  md.renderer.rules.publish_math_block = (tokens, idx) => renderMath(tokens[idx]!.content, true);
  md.renderer.rules.publish_math_inline = (tokens, idx) => renderMath(tokens[idx]!.content, false);
}
