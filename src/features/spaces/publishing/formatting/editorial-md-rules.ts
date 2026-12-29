import MarkdownIt, { type MarkdownIt as MarkdownItInstance, type Token } from "markdown-it";

import { toDesktopAssetUrl } from "../../../../foundation/desktop/asset-url";
import type { StagedPublishAsset } from "../../../../shared/contracts/generated/spaces/StagedPublishAsset";
import { renderCodeWindowHtml } from "./code-highlight";
import { registerPublishMathPlugin } from "./publish-math-plugin";
import type { CalloutKind, RichArticleTheme } from "./themes";

const CALLOUT_KINDS = new Set<CalloutKind>(["NOTE", "TIP", "IMPORTANT", "WARNING", "CAUTION"]);
const CALLOUT_PREFIX_RE = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*/iu;
const CJK_CLASS = "\\u4E00-\\u9FFF\\u3400-\\u4DBF";
const CJK_LATIN_RE = new RegExp(`([${CJK_CLASS}])([A-Za-z0-9])`, "gu");
const LATIN_CJK_RE = new RegExp(`([A-Za-z0-9%])([${CJK_CLASS}])`, "gu");
const FILE_ALT_RE = /\.(?:png|jpe?g|webp|gif|svg|avif)$/iu;

export interface EditorialRenderEnv {
  [key: string]: unknown;
  [key: symbol]: unknown;
  theme: RichArticleTheme;
  assetLookup: Map<string, string>;
  styledCallouts: boolean;
  listStack: Array<{ ordered: boolean; nextIndex: number }>;
}

const asEditorialEnv = (env: unknown): EditorialRenderEnv => env as EditorialRenderEnv;

export function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export const addOpticalCjkSpacing = (text: string): string =>
  text.replace(CJK_LATIN_RE, "$1 $2").replace(LATIN_CJK_RE, "$1 $2");

export function buildAssetUrlLookup(assets: readonly StagedPublishAsset[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const asset of assets) {
    map.set(toDesktopAssetUrl(asset.assetPath), asset.assetId);
    map.set(asset.assetPath, asset.assetId);
    map.set(`asset://localhost/${encodeURIComponent(asset.assetPath)}`, asset.assetId);
  }
  return map;
}

function mergeInlineStyle(baseStyle: string, existingStyle?: string | null): string {
  const extra = existingStyle?.trim();
  if (!extra) return baseStyle;
  return `${baseStyle.replace(/;+$/u, "")};${extra}`;
}

function findMatchingCloseIndex(tokens: readonly Token[], openIdx: number, closeType: string): number {
  const openType = tokens[openIdx]!.type;
  let depth = 0;
  for (let i = openIdx; i < tokens.length; i += 1) {
    if (tokens[i]!.type === openType) depth += 1;
    else if (tokens[i]!.type === closeType) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function trimLeadingBreakToken(children: Token[]): void {
  const head = children[0];
  if (head?.type === "softbreak" || head?.type === "hardbreak") children.shift();
}

function stripCalloutHeader(inlineToken: Token): CalloutKind | null {
  const children = inlineToken.children;
  const firstChild = children?.[0];
  if (!children || !firstChild || firstChild.type !== "text") return null;
  const match = CALLOUT_PREFIX_RE.exec(firstChild.content);
  const kind = match ? (match[1]!.toUpperCase() as CalloutKind) : null;
  if (!kind || !CALLOUT_KINDS.has(kind)) return null;
  firstChild.content = firstChild.content.slice(match![0].length);
  if (!firstChild.content) {
    children.shift();
    trimLeadingBreakToken(children);
  }
  return kind;
}

function isEmptyInline(token: Token): boolean {
  return !token.children || token.children.every((child) => child.type === "text" && !child.content.trim());
}

function isSoleImageInline(token: Token): boolean {
  const meaningful = (token.children ?? []).filter(
    (child) => !(child.type === "text" && !child.content.trim()),
  );
  return meaningful.length === 1 && meaningful[0]!.type === "image";
}

function tagBlockquoteParagraphs(
  tokens: readonly Token[],
  startIdx: number,
  endIdx: number,
  kind: CalloutKind | null,
): void {
  const directParagraphOpens: number[] = [];
  let depth = 0;
  for (let i = startIdx + 1; i < endIdx; i += 1) {
    const t = tokens[i]!;
    if (t.type === "blockquote_open") depth += 1;
    else if (t.type === "blockquote_close") depth -= 1;
    else if (depth === 0 && t.type === "paragraph_open" && !t.hidden) directParagraphOpens.push(i);
  }
  const role = kind ? "callout" : "blockquote";
  for (let i = 0; i < directParagraphOpens.length; i += 1) {
    const openTok = tokens[directParagraphOpens[i]!]!;
    openTok.meta = {
      ...openTok.meta,
      containerRole: role,
      isLastInContainer: i === directParagraphOpens.length - 1,
    };
  }
}

function applyCalloutIfPresent(tokens: Token[], openIdx: number, closeIdx: number): CalloutKind | null {
  if (tokens[openIdx + 1]?.type !== "paragraph_open" || tokens[openIdx + 2]?.type !== "inline") return null;
  const kind = stripCalloutHeader(tokens[openIdx + 2]!);
  if (!kind) return null;
  tokens[openIdx]!.meta = { ...tokens[openIdx]!.meta, calloutKind: kind };
  tokens[closeIdx]!.meta = { ...tokens[closeIdx]!.meta, calloutKind: kind };
  if (isEmptyInline(tokens[openIdx + 2]!) && tokens[openIdx + 3]?.type === "paragraph_close") {
    tokens[openIdx + 1]!.hidden = true;
    tokens[openIdx + 2]!.children = [];
    tokens[openIdx + 3]!.hidden = true;
  }
  return kind;
}

function hideStandaloneImageParagraph(tokens: readonly Token[], openIdx: number): boolean {
  if (tokens[openIdx + 1]?.type !== "inline" || tokens[openIdx + 2]?.type !== "paragraph_close") return false;
  if (!isSoleImageInline(tokens[openIdx + 1]!)) return false;
  tokens[openIdx]!.hidden = true;
  tokens[openIdx + 2]!.hidden = true;
  return true;
}

function preprocessEditorialTokens(tokens: Token[], styledCallouts: boolean): void {
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i]!;
    if (tok.type === "paragraph_open") {
      hideStandaloneImageParagraph(tokens, i);
      continue;
    }
    if (tok.type !== "blockquote_open") continue;
    const closeIdx = findMatchingCloseIndex(tokens, i, "blockquote_close");
    if (closeIdx < 0) continue;
    const calloutKind = styledCallouts ? applyCalloutIfPresent(tokens, i, closeIdx) : null;
    tagBlockquoteParagraphs(tokens, i, closeIdx, calloutKind);
  }
}

function resolveParagraphStyle(token: Token, theme: RichArticleTheme): string {
  const role = token.meta?.containerRole as "callout" | "blockquote" | undefined;
  const isLast = Boolean(token.meta?.isLastInContainer);
  if (role === "callout") return isLast ? theme.calloutLastBodyStyle : theme.calloutBodyStyle;
  if (role === "blockquote")
    return isLast ? theme.blockquoteLastParagraphStyle : theme.blockquoteParagraphStyle;
  return theme.pStyle;
}

function resolveHeadingStyle(tag: string, theme: RichArticleTheme): string {
  if (tag === "h1") return theme.h1Style;
  if (tag === "h2") return theme.h2Style;
  return theme.h3Style;
}

function registerListAndBlockRules(md: MarkdownItInstance): void {
  md.renderer.rules.bullet_list_open = (_tokens, _idx, _opts, rawEnv) => {
    const env = asEditorialEnv(rawEnv);
    const nested = env.listStack.length > 0;
    env.listStack.push({ ordered: false, nextIndex: 1 });
    return `<section style="${nested ? "margin:8px 0 4px 16px;padding:0;text-align:left;" : env.theme.listWrapStyle}">`;
  };
  md.renderer.rules.bullet_list_close = (_tokens, _idx, _opts, rawEnv) => {
    asEditorialEnv(rawEnv).listStack.pop();
    return "</section>";
  };
  md.renderer.rules.ordered_list_open = (tokens, idx, _opts, rawEnv) => {
    const env = asEditorialEnv(rawEnv);
    const nested = env.listStack.length > 0;
    const startAttr = Number(tokens[idx]!.attrGet("start") ?? 1);
    const startNum = Number.isFinite(startAttr) && startAttr >= 1 ? Math.floor(startAttr) : 1;
    env.listStack.push({ ordered: true, nextIndex: startNum });
    return `<section style="${nested ? "margin:8px 0 4px 16px;padding:0;text-align:left;" : env.theme.listWrapStyle}">`;
  };
  md.renderer.rules.ordered_list_close = (_tokens, _idx, _opts, rawEnv) => {
    asEditorialEnv(rawEnv).listStack.pop();
    return "</section>";
  };
  md.renderer.rules.list_item_open = (_tokens, _idx, _opts, rawEnv) => {
    const env = asEditorialEnv(rawEnv);
    const current = env.listStack.at(-1);
    const marker = current?.ordered
      ? `<span style="${env.theme.olNumStyle}">${current.nextIndex++}.</span>`
      : `<span style="${env.theme.ulBulletStyle}"></span>`;
    return `<section style="${env.theme.listRowStyle}">${marker}<section style="${env.theme.listBodyStyle}">`;
  };
  md.renderer.rules.list_item_close = () => "</section></section>";

  md.renderer.rules.blockquote_open = (tokens, idx, _opts, rawEnv) => {
    const env = asEditorialEnv(rawEnv);
    const calloutKind = tokens[idx]!.meta?.calloutKind as CalloutKind | undefined;
    if (!calloutKind) return `<blockquote style="${env.theme.blockquoteStyle}">`;
    const style = env.theme.callouts[calloutKind];
    return `<section style="${style.containerStyle}"><p style="${style.titleStyle}">${escapeHtml(style.label)}</p>`;
  };
  md.renderer.rules.blockquote_close = (tokens, idx) =>
    tokens[idx]!.meta?.calloutKind ? "</section>" : "</blockquote>";
}

function registerInlineAndTableRules(md: MarkdownItInstance): void {
  md.renderer.rules.heading_open = (tokens, idx, _opts, rawEnv) =>
    `<${tokens[idx]!.tag} style="${resolveHeadingStyle(tokens[idx]!.tag, asEditorialEnv(rawEnv).theme)}">`;
  md.renderer.rules.paragraph_open = (tokens, idx, _opts, rawEnv) =>
    tokens[idx]!.hidden
      ? ""
      : `<p style="${resolveParagraphStyle(tokens[idx]!, asEditorialEnv(rawEnv).theme)}">`;
  md.renderer.rules.paragraph_close = (tokens, idx) => (tokens[idx]!.hidden ? "" : "</p>");
  md.renderer.rules.strong_open = (_t, _i, _o, rawEnv) =>
    `<strong style="${asEditorialEnv(rawEnv).theme.strongStyle}">`;
  md.renderer.rules.em_open = (_t, _i, _o, rawEnv) => `<em style="${asEditorialEnv(rawEnv).theme.emStyle}">`;
  md.renderer.rules.code_inline = (tokens, idx, _opts, rawEnv) =>
    `<code style="${asEditorialEnv(rawEnv).theme.codeInlineStyle}">${escapeHtml(tokens[idx]!.content)}</code>`;
  md.renderer.rules.fence = (tokens, idx, _opts, rawEnv) =>
    renderCodeWindowHtml(tokens[idx]!.content, tokens[idx]!.info || "", asEditorialEnv(rawEnv).theme);
  md.renderer.rules.code_block = (tokens, idx, _opts, rawEnv) =>
    renderCodeWindowHtml(tokens[idx]!.content, "", asEditorialEnv(rawEnv).theme);
  md.renderer.rules.hr = (_t, _i, _o, rawEnv) =>
    `<section style="${asEditorialEnv(rawEnv).theme.hrStyle}"></section>`;
  md.renderer.rules.table_open = (_t, _i, _o, rawEnv) =>
    `<section style="${asEditorialEnv(rawEnv).theme.tableWrapStyle}"><table style="${asEditorialEnv(rawEnv).theme.tableStyle}">`;
  md.renderer.rules.table_close = () => "</table></section>";
  md.renderer.rules.th_open = (tokens, idx, _opts, rawEnv) =>
    `<th style="${mergeInlineStyle(asEditorialEnv(rawEnv).theme.thStyle, String(tokens[idx]!.attrGet("style") ?? ""))}">`;
  md.renderer.rules.td_open = (tokens, idx, _opts, rawEnv) =>
    `<td style="${mergeInlineStyle(asEditorialEnv(rawEnv).theme.tdStyle, String(tokens[idx]!.attrGet("style") ?? ""))}">`;
  md.renderer.rules.image = (tokens, idx, _opts, rawEnv) => {
    const env = asEditorialEnv(rawEnv);
    const token = tokens[idx]!;
    const src = String(token.attrGet("src") ?? "");
    const alt = token.content.trim();
    const assetId = env.assetLookup.get(src);
    const dataAttr = assetId ? ` data-knovum-asset-id="${escapeHtml(assetId)}"` : "";
    const captionHtml =
      alt.length > 0 && !FILE_ALT_RE.test(alt)
        ? `<p style="${env.theme.imageCaptionStyle}">${escapeHtml(addOpticalCjkSpacing(alt))}</p>`
        : "";
    return `<section data-knovum-image="1" style="${env.theme.imageWrapStyle}"><img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}"${dataAttr} style="${env.theme.imgStyle}" />${captionHtml}</section>`;
  };
}

const cachedRenderers: Partial<Record<"katex" | "unicode", MarkdownItInstance>> = {};

export function getEditorialMarkdownRenderer(mathMode: "katex" | "unicode"): MarkdownItInstance {
  if (cachedRenderers[mathMode]) return cachedRenderers[mathMode]!;
  const md = new MarkdownIt({ html: false, linkify: true, breaks: true, typographer: true });
  registerPublishMathPlugin(md, mathMode);
  md.core.ruler.push("editorial_preprocess", (state) => {
    const env = state.env as unknown as EditorialRenderEnv;
    preprocessEditorialTokens(state.tokens, Boolean(env?.styledCallouts));
  });
  registerListAndBlockRules(md);
  registerInlineAndTableRules(md);
  cachedRenderers[mathMode] = md;
  return md;
}
