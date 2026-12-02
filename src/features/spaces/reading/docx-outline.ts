import type { UiOutlineItem } from "../../../shared/ui/UiOutlineRail.vue";

interface DocxOutlineStyle {
  id?: string | null | undefined;
  name?: string | null | undefined;
  basedOn?: string | null | undefined;
  paragraphProps?: { outlineLevel?: number | undefined } | undefined;
}

export interface DocxOutlineDocument {
  stylesPart?: { styles?: readonly DocxOutlineStyle[] | undefined } | undefined;
}

const HEADING_STYLE_NAME = /^heading\s*([1-6])$/iu;
const HEADING_CLASS_SUFFIX = /^heading-?([1-6])$/iu;
const HEADING_TAG = /^H([1-6])$/u;
const MAX_OUTLINE_LEVEL = 6;
const OOXML_BODY_OUTLINE_LEVEL = 9;

function escapeDocxClassName(name: string): string {
  return name.replace(/[ .]+/gu, "-").replace(/[&]+/gu, "and").toLowerCase();
}

function headingLevelFromLabel(label: string | null | undefined): number | undefined {
  const match = label ? HEADING_STYLE_NAME.exec(label.trim()) : null;
  return match ? Number(match[1]) : undefined;
}

function parseExplicitOutlineLevel(level: number | undefined): number | "body" | undefined {
  if (typeof level !== "number" || !Number.isInteger(level)) return undefined;
  if (level >= 0 && level < MAX_OUTLINE_LEVEL) return level + 1;
  return level >= OOXML_BODY_OUTLINE_LEVEL ? "body" : undefined;
}

function ownStyleOutlineLevel(style: DocxOutlineStyle): number | "body" | undefined {
  const explicit = parseExplicitOutlineLevel(style.paragraphProps?.outlineLevel);
  if (explicit !== undefined) return explicit;
  return headingLevelFromLabel(style.name) ?? headingLevelFromLabel(style.id);
}

function resolveStyleOutlineLevel(
  style: DocxOutlineStyle,
  byId: ReadonlyMap<string, DocxOutlineStyle>,
  visited = new Set<string>(),
): number | undefined {
  if (style.id && visited.has(style.id)) return undefined;
  if (style.id) visited.add(style.id);
  const own = ownStyleOutlineLevel(style);
  if (own !== undefined) return own === "body" ? undefined : own;
  const parent = style.basedOn ? byId.get(style.basedOn) : undefined;
  return parent ? resolveStyleOutlineLevel(parent, byId, visited) : undefined;
}

function buildClassLevelMap(
  doc: DocxOutlineDocument | undefined,
  className: string,
): ReadonlyMap<string, number> {
  const styles = doc?.stylesPart?.styles ?? [];
  const byId = new Map<string, DocxOutlineStyle>();
  for (const style of styles) {
    if (style.id) byId.set(style.id, style);
  }
  const levels = new Map<string, number>();
  for (const style of styles) {
    if (!style.id) continue;
    const level = resolveStyleOutlineLevel(style, byId);
    if (level !== undefined) levels.set(`${className}_${escapeDocxClassName(style.id)}`, level);
  }
  return levels;
}

function resolveElementLevel(
  el: HTMLElement,
  classLevels: ReadonlyMap<string, number>,
  prefix: string,
): number | undefined {
  const tagMatch = HEADING_TAG.exec(el.tagName);
  if (tagMatch) return Number(tagMatch[1]);
  for (const cls of el.classList) {
    const mapped = classLevels.get(cls);
    if (mapped !== undefined) return mapped;
    if (!cls.startsWith(prefix)) continue;
    const fallback = HEADING_CLASS_SUFFIX.exec(cls.slice(prefix.length));
    if (fallback) return Number(fallback[1]);
  }
  return undefined;
}

/**
 * Extracts outline entries from a `docx-preview` container using OOXML style metadata
 * (`outlineLvl` / Heading styles) and stamps `data-docx-outline-id` on matched elements.
 */
export function extractDocxOutline(
  container: HTMLElement,
  doc?: DocxOutlineDocument,
  className = "knovum-docx",
): readonly UiOutlineItem[] {
  for (const prev of container.querySelectorAll<HTMLElement>("[data-docx-outline-id]")) {
    delete prev.dataset.docxOutlineId;
  }
  const classLevels = buildClassLevelMap(doc, className);
  const prefix = `${className}_`;
  const matched: { element: HTMLElement; label: string; level: number }[] = [];
  for (const el of container.querySelectorAll<HTMLElement>("p, h1, h2, h3, h4, h5, h6")) {
    if (el.closest("header, footer")) continue;
    const level = resolveElementLevel(el, classLevels, prefix);
    if (level === undefined) continue;
    const label = el.textContent?.replace(/\s+/gu, " ").trim();
    if (label) matched.push({ element: el, label, level });
  }
  if (matched.length <= 1) return [];
  return matched.map((entry, index) => {
    const id = String(index);
    entry.element.dataset.docxOutlineId = id;
    return { id, label: entry.label, level: entry.level };
  });
}
