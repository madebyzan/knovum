import type { GroundedCitation } from "../knowledge/schema/grounded-citation";
import type { MindMapBranch, MindMapDocument } from "./mind-map-document";

interface RawHeadingSection {
  readonly id: string;
  readonly title: string;
  readonly level: number;
  readonly headingIndex: number;
  readonly bodyLines: string[];
}

interface MutableBranch {
  id: string;
  title: string;
  level: number;
  body: string;
  bodyExcerpt: string;
  headingIndex: number;
  citationIndices: readonly number[];
  staleCitationCount: number;
  hasUncitedProse: boolean;
  children: MutableBranch[];
}

const HEADING_RE = /^(#{1,6})\s+(.+?)\s*#*$/u;
const FENCE_RE = /^(`{3,}|~{3,})/u;
const CITATION_MARKER_RE = /\[(\d+)\](?!\()/gu;
const FOOTNOTE_CITATION_RE = /\[\^(\d+)\]/gu;
const MAX_EXCERPT_CHARS = 180;
const AUTO_COLLAPSE_BRANCH_THRESHOLD = 12;

function extractCitationIndices(text: string): number[] {
  const indices = new Set<number>();
  for (const regex of [CITATION_MARKER_RE, FOOTNOTE_CITATION_RE]) {
    for (const match of text.matchAll(regex)) {
      const parsed = Number.parseInt(match[1] ?? "", 10);
      if (Number.isInteger(parsed) && parsed > 0) indices.add(parsed);
    }
  }
  return [...indices].toSorted((a, b) => a - b);
}

function countStaleCitations(
  indices: readonly number[],
  citationByIndex: ReadonlyMap<number, GroundedCitation>,
): number {
  let stale = 0;
  for (const index of indices) {
    const citation = citationByIndex.get(index);
    if (citation && citation.state !== "current") stale += 1;
  }
  return stale;
}

function toPlainExcerpt(body: string): string {
  const plain = body
    .replace(/```[\s\S]*?```/gu, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/gu, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/gu, "$1")
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/gu, (_, target: string, alias?: string) => alias ?? target)
    .replace(/[#>*`_~]+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
  if (plain.length <= MAX_EXCERPT_CHARS) return plain;
  return `${plain.slice(0, MAX_EXCERPT_CHARS - 1).trimEnd()}…`;
}

function updateFenceState(line: string, activeFence: string | undefined): string | undefined {
  const match = FENCE_RE.exec(line.trimStart());
  if (!match) return activeFence;
  const marker = match[1] ?? "";
  if (!activeFence) return marker;
  if (marker[0] === activeFence[0] && marker.length >= activeFence.length) return undefined;
  return activeFence;
}

function scanFlatSections(markdown: string): {
  readonly preamble: string;
  readonly sections: readonly RawHeadingSection[];
} {
  const lines = markdown.replace(/\r\n?/gu, "\n").split("\n");
  const preambleLines: string[] = [];
  const sections: RawHeadingSection[] = [];
  let activeFence: string | undefined;

  for (const line of lines) {
    activeFence = updateFenceState(line, activeFence);
    const headingMatch = !activeFence ? HEADING_RE.exec(line) : null;
    if (headingMatch) {
      const headingIndex = sections.length;
      sections.push({
        id: `md-branch-${headingIndex}`,
        title: (headingMatch[2] ?? "").trim(),
        level: (headingMatch[1] ?? "#").length,
        headingIndex,
        bodyLines: [],
      });
      continue;
    }
    const current = sections.at(-1);
    if (current) current.bodyLines.push(line);
    else preambleLines.push(line);
  }

  return { preamble: preambleLines.join("\n").trim(), sections };
}

function createBranchFromSection(
  section: RawHeadingSection,
  citationByIndex: ReadonlyMap<number, GroundedCitation>,
  hasCitations: boolean,
): MutableBranch {
  const body = section.bodyLines.join("\n").trim();
  const bodyExcerpt = toPlainExcerpt(body);
  const citationIndices = extractCitationIndices(`${section.title}\n${body}`);
  return {
    id: section.id,
    title: section.title,
    level: section.level,
    body,
    bodyExcerpt,
    headingIndex: section.headingIndex,
    citationIndices,
    staleCitationCount: countStaleCitations(citationIndices, citationByIndex),
    hasUncitedProse: hasCitations && citationIndices.length === 0 && bodyExcerpt.length >= 24,
    children: [],
  };
}

export function parseMarkdownToMindMap(
  title: string,
  markdown: string,
  citations: readonly GroundedCitation[] = [],
): MindMapDocument {
  const citationByIndex = new Map(citations.map((citation) => [citation.index, citation]));
  const { preamble, sections } = scanFlatSections(markdown);
  const roots: MutableBranch[] = [];
  const stack: MutableBranch[] = [];

  for (const section of sections) {
    const branch = createBranchFromSection(section, citationByIndex, citations.length > 0);
    while (stack.length && (stack.at(-1)?.level ?? 0) >= branch.level) stack.pop();
    const parent = stack.at(-1);
    if (parent) parent.children.push(branch);
    else roots.push(branch);
    stack.push(branch);
  }

  return { title: title.trim() || "Untitled", preamble, branches: roots };
}

function writeBranchMarkdown(branch: MindMapBranch, lines: string[]) {
  const hashes = "#".repeat(Math.min(6, Math.max(1, branch.level)));
  lines.push(`${hashes} ${branch.title.trim() || "Untitled"}`);
  if (branch.body.trim()) lines.push("", branch.body.trim());
  for (const child of branch.children) {
    lines.push("");
    writeBranchMarkdown(child, lines);
  }
}

export function serializeMarkdownMindMap(doc: MindMapDocument): string {
  const lines: string[] = [];
  if (doc.preamble.trim()) lines.push(doc.preamble.trim());
  for (const branch of doc.branches) {
    if (lines.length) lines.push("");
    writeBranchMarkdown(branch, lines);
  }
  return lines
    .join("\n")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();
}

function countMindMapBranches(branches: readonly MindMapBranch[]): number {
  let count = 0;
  for (const branch of branches) {
    count += 1 + countMindMapBranches(branch.children);
  }
  return count;
}

export function findMindMapBranch(
  branches: readonly MindMapBranch[],
  branchId: string,
): MindMapBranch | undefined {
  for (const branch of branches) {
    if (branch.id === branchId) return branch;
    const nested = findMindMapBranch(branch.children, branchId);
    if (nested) return nested;
  }
  return undefined;
}

/**
 * Progressive disclosure: for large documents (>12 branches), collapse branches at depth >= 2
 * that have children so the user lands on a crisp executive overview instead of a tall wall.
 */
export function collectOverviewCollapsedIds(
  doc: MindMapDocument,
  threshold = AUTO_COLLAPSE_BRANCH_THRESHOLD,
): Set<string> {
  if (countMindMapBranches(doc.branches) <= threshold) return new Set();
  return collectCollapsedIdsAtDepth(doc.branches, 2);
}

export function collectCollapsedIdsAtDepth(
  branches: readonly MindMapBranch[],
  collapseDepth: number,
  currentDepth = 1,
): Set<string> {
  const collapsed = new Set<string>();
  for (const branch of branches) {
    if (currentDepth >= collapseDepth && branch.children.length > 0) {
      collapsed.add(branch.id);
    }
    for (const id of collectCollapsedIdsAtDepth(branch.children, collapseDepth, currentDepth + 1)) {
      collapsed.add(id);
    }
  }
  return collapsed;
}
